import { describe, it, expect, afterEach } from 'vitest';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/server/app';
import { makeTmpRepo } from './helpers/tmpRepo';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function setup(files: Record<string, string> = { 'a.txt': 'one\n' }) {
  const repo = await makeTmpRepo(files);
  const app = createApp({ dataDir: await mkdtemp(join(tmpdir(), 'reviewer-data-')) });
  const port = await app.start(0);
  closers.push(() => app.close());
  const base = `http://127.0.0.1:${port}`;
  const id = await app.registerRepo(repo.dir);
  const api = async (path: string, init?: RequestInit) => {
    const r = await fetch(base + path, init);
    return { status: r.status, body: await r.json() };
  };
  const post = (path: string, body: unknown, method = 'POST') =>
    api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { repo, app, base, id, api, post, port };
}

/** Resolves true if an SSE "changed" event arrives within ms, else false. */
async function sawChanged(url: string, ms: number, trigger: () => Promise<void>): Promise<boolean> {
  const ctrl = new AbortController();
  const res = await fetch(url, { signal: ctrl.signal });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  await new Promise((r) => setTimeout(r, 400)); // let the watcher become ready
  await trigger();
  const deadline = Date.now() + ms;
  let seen = false;
  while (Date.now() < deadline && !seen) {
    const next = await Promise.race([
      reader.read(),
      new Promise<null>((r) => setTimeout(() => r(null), Math.max(1, deadline - Date.now()))),
    ]);
    if (next === null) break;
    if (next.done) break;
    if (dec.decode(next.value).includes('event: changed')) seen = true;
  }
  ctrl.abort();
  return seen;
}

describe('app', () => {
  it('diff endpoint returns files and comments', async () => {
    const s = await setup();
    await s.repo.write('a.txt', 'two\n');
    await s.post(`/api/repos/${s.id}/comments?mode=uncommitted`, { scope: 'overall', text: 'hi' });
    const r = await s.api(`/api/repos/${s.id}/diff?mode=uncommitted`);
    expect(r.status).toBe(200);
    expect(r.body.files.map((f: { path: string }) => f.path)).toEqual(['a.txt']);
    expect(r.body.comments[0].text).toBe('hi');
    expect(r.body.branch).toBe('main');
    expect(r.body.viewed).toEqual({});
  });

  it('POST /api/repos registers a repo and GET lists it with name', async () => {
    const s = await setup();
    const other = await makeTmpRepo({ 'x.txt': 'x\n' });
    const added = await s.post('/api/repos', { path: other.dir });
    expect(added.status).toBe(200);
    const list = await s.api('/api/repos');
    expect(list.body.find((r: { id: string }) => r.id === added.body.id)).toMatchObject({
      path: other.dir,
      name: other.dir.split('/').pop(),
    });
  });

  it('POST /api/repos with a non-git path returns 400 with message', async () => {
    const s = await setup();
    const dir = await mkdtemp(join(tmpdir(), 'reviewer-nogit-'));
    const r = await s.post('/api/repos', { path: dir });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/not a git repository/);
  });

  it('unknown repo id returns 404 with message', async () => {
    const s = await setup();
    const r = await s.api('/api/repos/nope/diff?mode=uncommitted');
    expect(r.status).toBe(404);
    expect(r.body.error).toMatch(/unknown repo/i);
  });

  it('bad base returns 400 with message', async () => {
    const s = await setup();
    const r = await s.api(`/api/repos/${s.id}/diff?mode=branch&base=nope`);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/nope/);
  });

  it('lists branches with a default base', async () => {
    const s = await setup();
    const r = await s.api(`/api/repos/${s.id}/branches`);
    expect(r.body.defaultBase).toBe('main');
  });

  it('comment CRUD round trip', async () => {
    const s = await setup();
    const q = '?mode=uncommitted';
    const c = (await s.post(`/api/repos/${s.id}/comments${q}`, { scope: 'overall', text: 'a' })).body;
    await s.post(`/api/repos/${s.id}/comments/${c.id}${q}`, { text: 'b' }, 'PATCH');
    await s.post(`/api/repos/${s.id}/comments/status${q}`, { ids: [c.id], status: 'sent' });
    let d = (await s.api(`/api/repos/${s.id}/diff${q}`)).body;
    expect(d.comments[0]).toMatchObject({ text: 'b', status: 'sent' });
    await s.api(`/api/repos/${s.id}/comments/${c.id}${q}`, { method: 'DELETE' });
    d = (await s.api(`/api/repos/${s.id}/diff${q}`)).body;
    expect(d.comments).toEqual([]);
  });

  it('edits line text without changing anchor or status', async () => {
    const s = await setup();
    await s.repo.write('a.txt', 'two\n');
    const url = `/api/repos/${s.id}`;
    const anchor = { path: 'a.txt', side: 'new', startLine: 1, endLine: 1, code: ['two'] };
    const { body: comment } = await s.post(`${url}/comments`, { scope: 'line', text: 'before', anchor });
    expect(comment).toMatchObject({ id: expect.any(String), scope: 'line', anchor });
    await s.post(`${url}/comments/status`, { ids: [comment.id], status: 'resolved' });

    const edited = await s.post(`${url}/comments/${comment.id}`, { text: 'after' }, 'PATCH');
    const expected = { ...comment, text: 'after', status: 'resolved' };
    expect(edited).toEqual({ status: 200, body: expected });
    expect((await s.api(`${url}/diff`)).body.comments).toEqual([expected]);
  });

  it('keeps the response contract for mutations targeting a missing comment', async () => {
    const s = await setup();
    const url = `/api/repos/${s.id}/comments/missing`;
    expect(await s.post(url, { text: 'edited' }, 'PATCH')).toEqual({ status: 200, body: null });
    expect(await s.api(url, { method: 'DELETE' })).toEqual({ status: 200, body: { ok: true } });
  });

  it('confirms only the copied comments and preserves a resolution made during copy', async () => {
    const s = await setup();
    const url = `/api/repos/${s.id}`;
    const create = async (text: string) => (await s.post(`${url}/comments`, { scope: 'overall', text })).body.id as string;
    const setStatus = (ids: string[], status: string) => s.post(`${url}/comments/status`, { ids, status });
    const copied = await create('copied');
    const resolved = await create('resolved while copying');
    await setStatus([resolved], 'resolved');
    const added = await create('added while copying');

    expect(await setStatus([copied, resolved, 'missing'], 'sent')).toEqual({ status: 200, body: { ok: true } });
    expect((await s.api(`${url}/diff`)).body.comments).toMatchObject([
      { id: copied, status: 'sent' }, { id: resolved, status: 'resolved' }, { id: added, status: 'open' },
    ]);
    expect(await setStatus([resolved], 'open')).toEqual({ status: 200, body: { ok: true } });
    expect((await s.api(`${url}/diff`)).body.comments).toMatchObject([
      { id: copied, status: 'sent' }, { id: resolved, status: 'open' }, { id: added, status: 'open' },
    ]);
  });

  it('viewed tick can be set and cleared', async () => {
    const s = await setup();
    await s.repo.write('a.txt', 'two\n');
    const q = '?mode=uncommitted';
    const hash = (await s.api(`/api/repos/${s.id}/diff${q}`)).body.files[0].hash;
    await s.post(`/api/repos/${s.id}/viewed${q}`, { path: 'a.txt', hash });
    expect((await s.api(`/api/repos/${s.id}/diff${q}`)).body.viewed).toEqual({ 'a.txt': hash });
    await s.post(`/api/repos/${s.id}/viewed${q}`, { path: 'a.txt', hash: null });
    expect((await s.api(`/api/repos/${s.id}/diff${q}`)).body.viewed).toEqual({});
  });

  it('SSE emits changed after a file is edited', async () => {
    const s = await setup();
    const seen = await sawChanged(`${s.base}/api/repos/${s.id}/events`, 4000, () => s.repo.write('a.txt', 'edited\n'));
    expect(seen).toBe(true);
  });

  it('SSE does not emit for noise inside .git/objects', async () => {
    const s = await setup();
    const seen = await sawChanged(`${s.base}/api/repos/${s.id}/events`, 1500, async () => {
      await mkdir(join(s.repo.dir, '.git', 'objects', 'zz'), { recursive: true });
      await writeFile(join(s.repo.dir, '.git', 'objects', 'zz', 'noise'), 'x');
    });
    expect(seen).toBe(false);
  });

  it('server listens on loopback only', async () => {
    const s = await setup();
    expect(s.app.server.address()).toMatchObject({ address: '127.0.0.1' });
  });
});

/** Raw request so tests can set Host and Origin, which fetch will not let them. */
function raw(port: number, opts: { method?: string; path: string; headers?: Record<string, string>; body?: string }) {
  return new Promise<{ status: number; body: string }>((ok, fail) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: opts.method ?? 'GET', path: opts.path, headers: opts.headers },
      (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => ok({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', fail);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

describe('local API hardening', () => {
  it('rejects a Host header that is not loopback (DNS rebinding)', async () => {
    const s = await setup();
    const r = await raw(s.port, { path: '/api/repos', headers: { host: `evil.example:${s.port}` } });
    expect(r.status).toBe(403);
    expect(r.body).not.toContain(s.repo.dir);
  });

  it('rejects a cross-origin Origin header', async () => {
    const s = await setup();
    const r = await raw(s.port, { path: '/api/repos', headers: { origin: 'http://evil.example' } });
    expect(r.status).toBe(403);
  });

  it('rejects a POST that is not application/json', async () => {
    const s = await setup();
    const r = await raw(s.port, {
      method: 'POST', path: `/api/repos/${s.id}/comments?mode=uncommitted`,
      headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ scope: 'overall', text: 'x' }),
    });
    expect(r.status).toBe(415);
    expect((await s.api(`/api/repos/${s.id}/diff?mode=uncommitted`)).body.comments).toEqual([]);
  });

  it('still accepts loopback and localhost hosts and the same origin', async () => {
    const s = await setup();
    const ok1 = await raw(s.port, { path: '/api/repos', headers: { host: `127.0.0.1:${s.port}`, origin: `http://127.0.0.1:${s.port}` } });
    const ok2 = await raw(s.port, { path: '/api/repos', headers: { host: `localhost:${s.port}` } });
    expect([ok1.status, ok2.status]).toEqual([200, 200]);
  });
});
