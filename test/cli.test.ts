import { describe, it, expect, afterEach } from 'vitest';
import net from 'node:net';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { review } from '../src/bootstrap/cli';
import { makeTmpRepo } from './helpers/tmpRepo';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
const dataDir = () => mkdtemp(join(tmpdir(), 'reviewer-cli-'));
const base = { open: false };

describe('review()', () => {
  it('starts a server and writes server.json', async () => {
    const dir = await dataDir();
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(r.close!);
    expect(r.reused).toBe(false);
    expect(r.url).toBe(`http://127.0.0.1:${r.port}/?repo=${r.repoId}`);
    const info = JSON.parse(await readFile(join(dir, 'server.json'), 'utf8'));
    expect(info).toMatchObject({ port: r.port, pid: process.pid });
    expect((await fetch(`http://127.0.0.1:${r.port}/api/repos`)).status).toBe(200);
  });

  it('second invocation reuses the running server', async () => {
    const dir = await dataDir();
    const a = await makeTmpRepo({ 'a.txt': 'x\n' });
    const b = await makeTmpRepo({ 'b.txt': 'y\n' });
    const first = await review(a.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(first.close!);
    const second = await review(b.dir, { ...base, dataDir: dir, preferredPort: 0 });
    expect(second.reused).toBe(true);
    expect(second.port).toBe(first.port);
    const list = await (await fetch(`http://127.0.0.1:${first.port}/api/repos`)).json();
    expect(list.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([first.repoId, second.repoId]));
  });

  it('stale server.json (dead pid) is replaced', async () => {
    const dir = await dataDir();
    await writeFile(join(dir, 'server.json'), JSON.stringify({ port: 1, pid: 999999 }));
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(r.close!);
    expect(r.reused).toBe(false);
    expect(JSON.parse(await readFile(join(dir, 'server.json'), 'utf8')).port).toBe(r.port);
  });

  it('non-git path rejects with a readable message', async () => {
    const dir = await dataDir();
    const notRepo = await mkdtemp(join(tmpdir(), 'reviewer-nogit-'));
    await expect(review(notRepo, { ...base, dataDir: dir, preferredPort: 0 })).rejects.toThrow(/not a git repository/);
  });

  it('falls back to a free port when the preferred port is busy', async () => {
    const blocker = net.createServer();
    await new Promise<void>((ok) => blocker.listen(0, '127.0.0.1', () => ok()));
    const busy = (blocker.address() as net.AddressInfo).port;
    closers.push(() => new Promise<void>((ok) => blocker.close(() => ok())));
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: await dataDir(), preferredPort: busy });
    closers.push(r.close!);
    expect(r.port).not.toBe(busy);
    expect(r.port).toBeGreaterThan(0);
  });
});
