import type { CommentStatusAction } from '../domain/comment';
import type { Anchor, Comment, CommentStatus, FileDiff, Mode } from '../shared/types';

export type RepoInfo = { id: string; path: string; name: string };
export type Query = { mode: Mode; base?: string };
export type DiffResponse = { files: FileDiff[]; comments: Comment[]; viewed: Record<string, string>; branch: string };
export type Branches = { local: string[]; remote: string[]; defaultBase: string | null };
export type NewComment = { scope: Comment['scope']; text: string; anchor?: Anchor; path?: string };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText);
  return body as T;
}
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const qs = (q: Query) => `?mode=${q.mode}${q.base ? `&base=${encodeURIComponent(q.base)}` : ''}`;
const r = (id: string) => `/api/repos/${id}`;

const statusByAction = {
  confirmCopy: 'sent',
  resolve: 'resolved',
  reopen: 'open',
} satisfies Record<CommentStatusAction, CommentStatus>;

export const api = {
  repos: () => call<RepoInfo[]>('/api/repos'),
  addRepo: (path: string) => call<{ id: string }>('/api/repos', json('POST', { path })),
  branches: (id: string) => call<Branches>(`${r(id)}/branches`),
  diff: (id: string, q: Query) => call<DiffResponse>(`${r(id)}/diff${qs(q)}`),
  addComment: (id: string, q: Query, c: NewComment) => call<Comment>(`${r(id)}/comments${qs(q)}`, json('POST', c)),
  editComment: (id: string, q: Query, cid: string, text: string) =>
    call<Comment | null>(`${r(id)}/comments/${cid}${qs(q)}`, json('PATCH', { text })),
  deleteComment: (id: string, q: Query, cid: string) =>
    call<{ ok: true }>(`${r(id)}/comments/${cid}${qs(q)}`, { method: 'DELETE' }),
  changeCommentStatus: (id: string, q: Query, ids: string[], action: CommentStatusAction) =>
    call<{ ok: true }>(`${r(id)}/comments/status${qs(q)}`, json('POST', { ids, status: statusByAction[action] })),
  setViewed: (id: string, q: Query, path: string, hash: string | null) =>
    call<{ ok: true }>(`${r(id)}/viewed${qs(q)}`, json('POST', { path, hash })),
};

/** Calls onChange whenever the server reports that the repo changed. Returns an unsubscribe function. */
export function subscribe(repoId: string, onChange: () => void): () => void {
  const es = new EventSource(`${r(repoId)}/events`);
  es.addEventListener('changed', () => onChange());
  return () => es.close();
}
