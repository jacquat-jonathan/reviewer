import http from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { assertGitRepo, currentBranch, getRawDiff, listBranches, ReviewerError } from './git';
import { parseDiff } from './parse';
import { reanchor } from './anchor';
import { createStore, type StoreKey } from './store';
import { watchRepo } from './watch';
import type { CommentStatusAction } from '../domain/comment';
import type { CommentStatus } from '../shared/types';

const statusActions = {
  sent: 'confirmCopy',
  resolved: 'resolve',
  open: 'reopen',
} satisfies Record<CommentStatus, CommentStatusAction>;

function isCommentStatus(value: unknown): value is CommentStatus {
  return typeof value === 'string' && Object.hasOwn(statusActions, value);
}

type Repo = { id: string; path: string; name: string };
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

export function createApp(opts: { dataDir: string; webDir?: string }) {
  const webDir = opts.webDir ?? resolve(import.meta.dirname, '../../dist/web');
  const store = createStore(opts.dataDir);
  const registryFile = join(opts.dataDir, 'registry.json');
  const repos = new Map<string, Repo>();
  try {
    for (const r of JSON.parse(readFileSync(registryFile, 'utf8')) as Repo[]) repos.set(r.id, r);
  } catch {
    /* no registry yet */
  }

  async function registerRepo(path: string): Promise<string> {
    const p = resolve(path);
    await assertGitRepo(p);
    const id = createHash('sha1').update(p).digest('hex').slice(0, 10);
    repos.set(id, { id, path: p, name: basename(p) });
    mkdirSync(opts.dataDir, { recursive: true });
    writeFileSync(registryFile, JSON.stringify([...repos.values()], null, 2));
    return id;
  }

  // --- live updates: one watcher per repo, shared by all open pages ---
  type Entry = { watcher: ReturnType<typeof watchRepo>; clients: Set<http.ServerResponse> };
  const entries = new Map<string, Promise<Entry>>();

  async function subscribe(repo: Repo, req: http.IncomingMessage, res: http.ServerResponse) {
    let entryP = entries.get(repo.id);
    if (!entryP) {
      entryP = (async () => {
        const clients = new Set<http.ServerResponse>();
        const watcher = watchRepo(
          repo.path,
          () => {
            for (const c of clients) c.write('event: changed\ndata: {}\n\n');
          },
          300,
          (e) => console.error(`reviewer: file watcher problem in ${repo.path}:`, e instanceof Error ? e.message : e),
        );
        await watcher.ready;
        return { watcher, clients };
      })();
      entries.set(repo.id, entryP);
    }
    const entry = await entryP;
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': connected\n\n');
    entry.clients.add(res);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      entry.clients.delete(res);
      if (entry.clients.size === 0 && entries.get(repo.id) === entryP) {
        entries.delete(repo.id);
        void entry.watcher.close();
      }
    });
  }

  // --- helpers ---
  const send = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  async function readBody(req: http.IncomingMessage): Promise<any> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    if (!chunks.length) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, 'Invalid JSON body');
    }
  }

  async function keyFor(repo: Repo, url: URL): Promise<StoreKey> {
    const mode = url.searchParams.get('mode') === 'branch' ? 'branch' : 'uncommitted';
    const base = url.searchParams.get('base') ?? undefined;
    return { mode, base, branch: mode === 'branch' ? await currentBranch(repo.path) : undefined };
  }

  async function serveStatic(pathname: string, res: http.ServerResponse) {
    const root = resolve(webDir);
    let file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
    if (!file.startsWith(root) || !isFile(file)) file = join(root, 'index.html');
    if (!isFile(file)) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('UI not built yet: run `npm run build` in the reviewer folder.');
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const { pathname } = url;
    const method = req.method ?? 'GET';

    // Binding to loopback is not enough: a web page can still reach the server through the browser
    // (DNS rebinding, or a cross-site POST). Only our own page, opened on this address, may talk to it.
    const port = (server.address() as AddressInfo).port;
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? ''))
      throw new HttpError(403, 'Forbidden host');
    const origin = req.headers.origin;
    if (origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(origin))
      throw new HttpError(403, 'Forbidden origin');
    if (['POST', 'PATCH', 'PUT'].includes(method) && !/^application\/json\b/i.test(req.headers['content-type'] ?? ''))
      throw new HttpError(415, 'Content-Type must be application/json');

    if (!pathname.startsWith('/api/')) return serveStatic(pathname, res);

    if (pathname === '/api/repos') {
      if (method === 'GET') return send(res, 200, [...repos.values()]);
      if (method === 'POST') {
        const { path } = await readBody(req);
        if (typeof path !== 'string' || !path) throw new HttpError(400, 'A repository path is required');
        return send(res, 200, { id: await registerRepo(path) });
      }
    }

    const m = /^\/api\/repos\/([^/]+)\/(.+)$/.exec(pathname);
    if (!m) throw new HttpError(404, 'Not found');
    const repo = repos.get(m[1]);
    if (!repo) throw new HttpError(404, `Unknown repo "${m[1]}"`);
    const rest = m[2];

    if (rest === 'events' && method === 'GET') return subscribe(repo, req, res);
    if (rest === 'branches' && method === 'GET') return send(res, 200, await listBranches(repo.path));

    if (rest === 'diff' && method === 'GET') {
      const key = await keyFor(repo, url);
      const raw = await getRawDiff(repo.path, key.mode, key.base);
      const files = parseDiff(raw);
      await store.pruneViewed(repo.path, key, files);
      const data = await store.load(repo.path, key);
      return send(res, 200, {
        files,
        comments: data.comments.map((c) => reanchor(c, files)),
        viewed: data.viewed,
        branch: await currentBranch(repo.path),
      });
    }

    const key = await keyFor(repo, url);
    if (rest === 'comments' && method === 'POST') {
      const b = await readBody(req);
      if (!['line', 'file', 'overall'].includes(b.scope) || typeof b.text !== 'string')
        throw new HttpError(400, 'A comment needs a scope and text');
      return send(res, 200, await store.addComment(repo.path, key, { scope: b.scope, text: b.text, anchor: b.anchor, path: b.path }));
    }
    if (rest === 'comments/status' && method === 'POST') {
      const { ids, status } = (await readBody(req) ?? {}) as { ids?: unknown; status?: unknown };
      if (!Array.isArray(ids) || !ids.every((id: unknown) => typeof id === 'string') || !isCommentStatus(status))
        throw new HttpError(400, 'ids and a valid status are required');
      await store.changeComments(repo.path, key, ids, { type: statusActions[status] });
      return send(res, 200, { ok: true });
    }
    const c = /^comments\/([^/]+)$/.exec(rest);
    if (c && method === 'PATCH') {
      const b = await readBody(req);
      if (typeof b?.text !== 'string') throw new HttpError(400, 'A comment edit needs text');
      const results = await store.changeComments(repo.path, key, [c[1]], { type: 'edit', text: b.text });
      const result = results.get(c[1]);
      return send(res, 200, result && 'comment' in result ? result.comment : null);
    }
    if (c && method === 'DELETE') {
      await store.changeComments(repo.path, key, [c[1]], { type: 'delete' });
      return send(res, 200, { ok: true });
    }
    if (rest === 'viewed' && method === 'POST') {
      const b = await readBody(req);
      if (typeof b.path !== 'string') throw new HttpError(400, 'path is required');
      await store.setViewed(repo.path, key, b.path, b.hash ?? null);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(404, 'Not found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (res.headersSent) return res.end();
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      if (e instanceof ReviewerError) return send(res, 400, { error: e.message });
      send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    });
  });

  return {
    server,
    registerRepo,
    start: (port = 0) =>
      new Promise<number>((ok, fail) => {
        server.once('error', fail);
        server.listen(port, '127.0.0.1', () => ok((server.address() as AddressInfo).port));
      }),
    close: async () => {
      for (const p of entries.values()) await (await p).watcher.close();
      entries.clear();
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
    },
  };
}
