import { describe, it, expect } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore, storeKey } from '../src/server/store';
import type { FileDiff } from '../src/shared/types';

const key = { mode: 'uncommitted' as const };
const mk = async () => createStore(await mkdtemp(join(tmpdir(), 'reviewer-data-')));
const input = (text: string) => ({ scope: 'overall' as const, text });
const f = (path: string, hash: string): FileDiff => ({
  path, status: 'modified', added: 0, removed: 0, hunks: [], collapsedByDefault: false, hash,
});

describe('store', () => {
  it('uncommitted key is the same before and after a commit', () => {
    expect(storeKey({ mode: 'uncommitted', branch: 'a' })).toBe(storeKey({ mode: 'uncommitted', branch: 'b' }));
    expect(storeKey({ mode: 'branch', branch: 'a', base: 'develop' })).not.toBe(
      storeKey({ mode: 'branch', branch: 'b', base: 'develop' }),
    );
  });

  it('new comments start open and not outdated', async () => {
    const s = await mk();
    const c = await s.addComment('/r', key, input('hello'));
    expect(c).toMatchObject({ status: 'open', outdated: false, text: 'hello' });
    expect(c.id).toBeTruthy();
  });

  it('store survives a reload from disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'reviewer-data-'));
    await createStore(dir).addComment('/r', key, input('kept'));
    const loaded = await createStore(dir).load('/r', key);
    expect(loaded.comments.map((c) => c.text)).toEqual(['kept']);
  });

  it('applies comment commands and reports missing IDs', async () => {
    const s = await mk();
    const a = await s.addComment('/r', key, input('a'));
    const b = await s.addComment('/r', key, input('b'));
    await s.changeComments('/r', key, [a.id], { type: 'edit', text: 'a2' });
    const copied = await s.changeComments('/r', key, [a.id, b.id, b.id, 'missing'], { type: 'confirmCopy' });
    expect([...copied.keys()]).toEqual([a.id, b.id, 'missing']);
    expect(copied.get(a.id)?.kind).toBe('updated');
    expect(copied.get('missing')).toEqual({ kind: 'missing' });
    const deleted = await s.changeComments('/r', key, [b.id], { type: 'delete' });
    expect(deleted.get(b.id)).toEqual({ kind: 'deleted' });
    const { comments } = await s.load('/r', key);
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({ text: 'a2', status: 'sent' });
  });

  it('comments are separated by repo and key', async () => {
    const s = await mk();
    await s.addComment('/r1', key, input('x'));
    expect((await s.load('/r2', key)).comments).toEqual([]);
    expect((await s.load('/r1', { mode: 'branch', branch: 'b', base: 'main' })).comments).toEqual([]);
  });

  it('viewed tick is dropped when the file hash changes', async () => {
    const s = await mk();
    await s.setViewed('/r', key, 'a.kt', 'h1');
    await s.setViewed('/r', key, 'b.kt', 'h2');
    await s.pruneViewed('/r', key, [f('a.kt', 'h1'), f('b.kt', 'CHANGED')]);
    expect((await s.load('/r', key)).viewed).toEqual({ 'a.kt': 'h1' });
    await s.setViewed('/r', key, 'a.kt', null);
    expect((await s.load('/r', key)).viewed).toEqual({});
  });

  it('concurrent saves do not corrupt the file', async () => {
    const s = await mk();
    await Promise.all(Array.from({ length: 25 }, (_, i) => s.addComment('/r', key, input(`c${i}`))));
    const { comments } = await s.load('/r', key);
    expect(comments).toHaveLength(25);
    expect(new Set(comments.map((c) => c.id)).size).toBe(25);
  });
});
