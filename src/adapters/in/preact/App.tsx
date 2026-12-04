import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { FileDiff } from '../../../domain/types';
import { buildPrompt, commentsForPrompt } from '../../../domain/prompt';
import type { Branches, DiffResponse, Query, RepoInfo } from '../../../application/review-model';
import type { SessionClient } from '../../../application/review-client';
import { CommentBox } from './components/CommentBox';
import { Toolbar } from './components/Toolbar';
import { CommentThread } from './components/CommentThread';
import { DiffView, type Layout } from './components/DiffView';
import { FileList } from './components/FileList';
import { LineHint } from './components/LineHint';
import { visibleComments } from './comment-visibility';
import { startDraft } from '../../../application/draft';
import { runAction } from '../../../application/action';
import { createLatest } from '../../../application/latest';
import { useTheme } from './useTheme';
import { goneComments } from '../../../application/placement';
import { ReviewContext, type Draft, type ReviewCtx } from './review-context';

function useLayout(): [Layout, (l: Layout) => void] {
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      return localStorage.getItem('reviewer.layout') === 'split' ? 'split' : 'unified';
    } catch {
      return 'unified';
    }
  });
  return [
    layout,
    (l) => {
      setLayout(l);
      try {
        localStorage.setItem('reviewer.layout', l);
      } catch {
        /* not remembered */
      }
    },
  ];
}

type SavedView = { repoId?: string; mode?: 'uncommitted' | 'branch'; base?: string };

function readView(): SavedView {
  try {
    return JSON.parse(localStorage.getItem('reviewer.view') ?? '{}') as SavedView;
  } catch {
    return {};
  }
}

export function App({ client }: { client: SessionClient }) {
  const [theme, toggleTheme] = useTheme();
  const [layout, setLayout] = useLayout();
  const [repos, setRepos] = useState<RepoInfo[]>([]);
  const [saved] = useState(readView);
  const [repoId, setRepoId] = useState<string | null>(new URLSearchParams(location.search).get('repo') ?? saved.repoId ?? null);
  const [query, setQuery] = useState<Query>({ mode: saved.mode ?? 'uncommitted', base: saved.base });
  const [branches, setBranches] = useState<Branches | null>(null);
  const [data, setData] = useState<DiffResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [generalOpen, setGeneralOpen] = useState(false);

  useEffect(() => {
    client.repos().then((list) => {
      setRepos(list);
      if (!list.some((r) => r.id === repoId)) setRepoId(list[0]?.id ?? null);
    }).catch((e: Error) => setError(e.message));
  }, [client]);

  // Remember the selection across reloads.
  useEffect(() => {
    try {
      localStorage.setItem('reviewer.view', JSON.stringify({ repoId, mode: query.mode, base: query.base }));
    } catch {
      /* not remembered */
    }
  }, [repoId, query.mode, query.base]);

  // Branch list for the base picker; preselect the default base when branch mode has none yet.
  useEffect(() => {
    if (!repoId) return;
    client.branches(repoId).then(setBranches).catch((e: Error) => setError(e.message));
  }, [client, repoId]);
  useEffect(() => {
    if (query.mode === 'branch' && !query.base && branches?.defaultBase) setQuery({ mode: 'branch', base: branches.defaultBase });
  }, [query.mode, query.base, branches]);

  // Only the newest diff request may update the page: a slow answer for a repo or mode the reviewer has
  // already left must never overwrite the current view.
  const latest = useRef(createLatest());
  const load = useCallback(async () => {
    const isCurrent = latest.current.begin();
    if (!repoId || (query.mode === 'branch' && !query.base)) return;
    try {
      const d = await client.diff(repoId, query);
      if (!isCurrent()) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (isCurrent()) setError((e as Error).message);
    }
  }, [client, repoId, query.mode, query.base]);
  useEffect(() => { void load(); }, [load]);

  // Live refresh: the server tells us when the repo changed. Re-reading keeps scroll and open drafts,
  // because components are keyed by file path and the draft lives in App state.
  useEffect(() => (repoId ? client.subscribe(repoId, () => void load()) : undefined), [client, repoId, load]);

  const toggleViewed = (f: FileDiff, viewed: boolean) =>
    run(() => client.setViewed(repoId!, query, f.path, viewed ? f.hash : null));

  const addRepo = async (path: string) => {
    try {
      const { id } = await client.addRepo(path);
      setRepos(await client.repos());
      setRepoId(id);
      setData(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Run an API change, then re-read the diff so the page always shows the server's state. */
  const run = (fn: () => Promise<unknown>): Promise<boolean> => runAction(fn, load, setError);

  const all = data?.comments ?? [];
  const visible = visibleComments(all, showResolved);
  const open = commentsForPrompt(all);
  const repo = repos.find((r) => r.id === repoId);

  const ctx: ReviewCtx = {
    comments: visible,
    draft,
    beginDraft: (file: FileDiff, side, line, extend) => setDraft((d) => startDraft(d, file, side, line, extend)),
    setDraftText: (text) => setDraft((d) => (d ? { ...d, text } : d)),
    cancelDraft: () => setDraft(null),
    submitDraft: (text: string) =>
      run(async () => {
        if (!draft || !repoId) return;
        await client.addComment(repoId, query, {
          scope: 'line',
          text,
          anchor: { path: draft.path, side: draft.side, startLine: draft.start, endLine: draft.end, code: draft.code },
        });
        setDraft(null);
      }),
    addFileComment: (path, text) => run(() => client.addComment(repoId!, query, { scope: 'file', path, text })),
    editComment: (id, text) => run(() => client.editComment(repoId!, query, id, text)),
    deleteComment: (id) => run(() => client.deleteComment(repoId!, query, id)),
    changeStatus: (ids, action) => run(() => client.changeCommentStatus(repoId!, query, ids, action)),
  };

  const copyPrompt = async () => {
    const text = buildPrompt(
      { repoName: repo?.name ?? 'the repository', mode: query.mode, base: query.base, branch: data?.branch },
      all,
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError('Could not copy to the clipboard. Nothing was marked as sent.');
      return;
    }
    await ctx.changeStatus(open.map((c) => c.id), 'confirmCopy');
  };

  const overall = visible.filter((c) => c.scope === 'overall');
  const gone = data ? goneComments(data.files, visible) : [];

  return (
    <ReviewContext.Provider value={ctx}>
      <div class="app">
        <header class="topbar">
          <span class="title">Reviewer</span>
          {repo && <span>{repo.name}{data ? ` · ${data.branch}` : ''}</span>}
          <span class="spacer" />
          <label class="check"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved((e.target as HTMLInputElement).checked)} /> Show resolved</label>
          <button onClick={() => setGeneralOpen(true)}>General comment</button>
          <div class="seg" role="group" aria-label="Layout">
            <button class={layout === 'unified' ? 'on' : ''} onClick={() => setLayout('unified')}>Unified</button>
            <button class={layout === 'split' ? 'on' : ''} onClick={() => setLayout('split')}>Split</button>
          </div>
          <button onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
          <button class="primary" disabled={open.length === 0} onClick={copyPrompt}>Copy as prompt ({open.length})</button>
        </header>
        <Toolbar
          repos={repos}
          repoId={repoId}
          query={query}
          branches={branches}
          onRepo={(id) => { setRepoId(id); setData(null); }}
          onQuery={(q) => { setQuery(q); setData(null); }}
          onAddRepo={addRepo}
          onRefresh={() => void load()}
        />
        <LineHint />
        {error && <div class="banner">{error}</div>}
        <div class="layout">
          <FileList files={data?.files ?? []} comments={visible} viewed={data?.viewed ?? {}} onViewed={toggleViewed} />
          <main class="content">
            {generalOpen && (
              <CommentBox
                onCancel={() => setGeneralOpen(false)}
                onSubmit={async (text) => {
                  if (await run(() => client.addComment(repoId!, query, { scope: 'overall', text }))) setGeneralOpen(false);
                }}
              />
            )}
            {overall.length > 0 && <CommentThread comments={overall} />}
            {data ? <DiffView files={data.files} layout={layout} /> : !error && <div class="empty">Loading…</div>}
            {gone.length > 0 && (
              <section class="file">
                <header class="file-head"><span class="path">Unplaced comments</span></header>
                <div class="row-extra pad"><CommentThread comments={gone} /></div>
              </section>
            )}
          </main>
        </div>
      </div>
    </ReviewContext.Provider>
  );
}
