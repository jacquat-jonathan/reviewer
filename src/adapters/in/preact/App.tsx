import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Query } from '../../../application/review-model';
import { CommentBox } from './components/CommentBox';
import { Toolbar } from './components/Toolbar';
import { CommentThread } from './components/CommentThread';
import { DiffView, type Layout } from './components/DiffView';
import { FileList } from './components/FileList';
import { LineHint } from './components/LineHint';
import { useTheme } from './useTheme';
import { ReviewContext, type ReviewCtx } from './review-context';
import type { Session } from '../../../application/session';
import { reviewViewModel } from './view-model';
import type { AgentPort } from '../../../application/session';
import type { AgentReview } from '../../../domain/agent-review';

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

const shallowEqual = (a: unknown[], b: unknown[]) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

function ReviewBody({ session, showResolved, layout, agent }: { session: Session; showResolved: boolean; layout: Layout; agent?: AgentReview }) {
  const [, render] = useState(0);
  useLayoutEffect(
    () =>
      session.subscribeSelector(
        (state) => [state.data, state.draft, state.textDrafts, state.error, state.repoId, state.query],
        () => render((n) => n + 1),
        shallowEqual,
      ),
    [session],
  );
  const {
    repoId,
    query,
    data,
    error,
    draft,
    comments: visible,
    overall,
    gone,
    textDrafts,
  } = reviewViewModel(session, showResolved);
  const ctx: ReviewCtx = {
    comments: visible,
    replies: agent?.replies,
    draft,
    textDrafts,
    beginDraft: session.beginDraft,
    setDraftText: session.setDraftText,
    cancelDraft: session.cancelDraft,
    submitDraft: session.submitDraft,
    openTextDraft: session.openTextDraft,
    setTextDraft: session.setTextDraft,
    cancelTextDraft: session.cancelTextDraft,
    addFileComment: (path, text) => session.submitTextDraft(`file:${path}`, { scope: 'file', path, text }),
    editComment: session.editComment,
    deleteComment: session.deleteComment,
    changeStatus: session.changeStatus,
  };
  return (
    <ReviewContext.Provider value={ctx}>
      <div class="layout">
        <FileList
          files={data?.files ?? []}
          comments={visible}
          viewed={data?.viewed ?? {}}
          onViewed={session.setViewed}
        />
        <main class="content">
          {textDrafts.overall && (
            <CommentBox
              key={`${repoId}:${query.mode}:${query.base ?? ''}:${data?.branch ?? ''}`}
              initial={textDrafts.overall.text}
              onTextChange={(text) => session.setTextDraft('overall', text)}
              onCancel={() => session.cancelTextDraft('overall')}
              onSubmit={async (text) => {
                await session.submitTextDraft('overall', { scope: 'overall', text });
              }}
            />
          )}
          {overall.length > 0 && <CommentThread comments={overall} />}
          {data ? <DiffView files={data.files} layout={layout} /> : !error && <div class="empty">Loading…</div>}
          {gone.length > 0 && (
            <section class="file">
              <header class="file-head">
                <span class="path">Unplaced comments</span>
              </header>
              <div class="row-extra pad">
                <CommentThread comments={gone} />
              </div>
            </section>
          )}
        </main>
      </div>
    </ReviewContext.Provider>
  );
}

type ReviewAppProps = { session: Session; agentClient?: AgentPort | null };

export function App({ bindingMissing, ...props }: ReviewAppProps & { bindingMissing?: boolean }) {
  if (bindingMissing) return <div class="banner">This review link is missing its reviewer token. Open the original link to resume.</div>;
  return <ReviewApp {...props} />;
}

function ReviewApp({ session, agentClient }: ReviewAppProps) {
  const [agent, setAgent] = useState<AgentReview | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const inspectSequenceRef = useRef(0);
  const [, render] = useState(0);
  const [theme, toggleTheme] = useTheme();
  const [layout, setLayout] = useLayout();
  const [saved] = useState(readView);
  const [showResolved, setShowResolved] = useState(false);
  useEffect(() => {
    const off = session.subscribeSelector(
      (state) => [state.repoId, state.query, state.repos, state.branches, state.data, state.error, state.copyPending],
      () => render((n) => n + 1),
      shallowEqual,
    );
    void session.initialize(new URLSearchParams(location.search).get('repo') ?? (agentClient ? undefined : saved.repoId), {
      mode: agentClient ? 'uncommitted' : saved.mode ?? 'uncommitted',
      base: agentClient ? undefined : saved.base,
    });
    return () => {
      off();
      session.dispose();
    };
  }, [session, saved, agentClient]);
  useEffect(() => {
    if (!agentClient) return;
    let alive = true;
    const inspect = () => {
      const seq = ++inspectSequenceRef.current;
      return agentClient.inspect().then((value) => {
        if (alive && seq === inspectSequenceRef.current) setAgent(value);
      }).catch((error: unknown) => {
        if (alive && seq === inspectSequenceRef.current) setAgentError(error instanceof Error ? error.message : String(error));
      });
    };
    void inspect();
    const timer = setInterval(() => void inspect(), 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [agentClient]);
  const vm = reviewViewModel(session, showResolved);
  const { repoId, query, repos, branches, data, error, open, repo } = vm;
  useEffect(() => {
    if (!repoId) return;
    try {
      localStorage.setItem('reviewer.view', JSON.stringify({ repoId, mode: query.mode, base: query.base }));
    } catch {
      /* unavailable */
    }
  }, [repoId, query.mode, query.base]);
  const copyPrompt = () => session.copyPrompt((text) => navigator.clipboard.writeText(text));
  const agentAction = async (action: () => Promise<unknown>) => {
    if (!agentClient || agentBusy) return;
    setAgentBusy(true);
    try {
      await action();
      const seq = ++inspectSequenceRef.current;
      const updated = await agentClient.inspect();
      if (seq === inspectSequenceRef.current) setAgent(updated);
      await session.refresh();
      setAgentError(null);
    } catch (error) { setAgentError(error instanceof Error ? error.message : String(error)); }
    finally { setAgentBusy(false); }
  };
  const setQuery = (next: Query) => {
    if (repoId) session.activate(repoId, next);
  };
  return (
    <div class="app">
      <header class="topbar">
        <span class="title">Reviewer</span>
        {repo && (
          <span>
            {repo.name}
            {data ? ` · ${data.branch}` : ''}
          </span>
        )}
        <span class="spacer" />
        <label class="check">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved((e.target as HTMLInputElement).checked)}
          />{' '}
          Show resolved
        </label>
        <button disabled={!data || !!agent?.closed} onClick={() => session.openTextDraft('overall')}>
          General comment
        </button>
        <div class="seg" role="group" aria-label="Layout">
          <button class={layout === 'unified' ? 'on' : ''} onClick={() => setLayout('unified')}>
            Unified
          </button>
          <button class={layout === 'split' ? 'on' : ''} onClick={() => setLayout('split')}>
            Split
          </button>
        </div>
        <button onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
        {agentClient ? (
          <>
            <button class="primary" disabled={!agent || agent.closed || !!agent.activeBatchId || agentBusy || open.length === 0} onClick={() => void agentAction(() => agentClient.send(open.map((comment) => comment.id)))}>
              Send to agent ({open.length})
            </button>
            <button disabled={!agent || agent.closed || agentBusy} onClick={() => void agentAction(() => agentClient.close())}>Close review</button>
          </>
        ) : <button class="primary" disabled={open.length === 0} onClick={copyPrompt}>Copy as prompt ({open.length})</button>}
      </header>
      {agentClient ? <div class="toolbar">Agent review {agent?.closed ? '· closed' : agent?.activeBatchId ? '· waiting for agent' : '· ready for feedback'} <button onClick={() => void session.refresh()}>Refresh</button></div> : (
      <Toolbar
        repos={repos}
        repoId={repoId}
        query={query}
        branches={branches}
        onRepo={(id) => session.activate(id, query)}
        onQuery={setQuery}
        onAddRepo={session.addRepo}
        onRefresh={() => void session.refresh()}
      />
      )}
      {agentError && <div class="banner" role="alert">{agentError}</div>}
      <LineHint />
      {(error || vm.copyPending) && (
        <div class="banner">
          {error ?? 'Prompt copied. Confirmation is pending.'}{' '}
          {vm.copyPending && (
            <button onClick={() => void session.confirmCopy(vm.copyPending!)}>Retry confirmation</button>
          )}
        </div>
      )}
      <fieldset disabled={!!agentClient && (!agent || agent.closed)} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <ReviewBody key={`${repoId}:${query.mode}:${query.base ?? ''}:${data?.branch ?? ''}`} session={session} showResolved={showResolved} layout={layout} agent={agent ?? undefined} />
      </fieldset>
    </div>
  );
}
