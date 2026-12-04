import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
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

export function App({ session }: { session: Session }) {
  const [, render] = useState(0);
  const [theme, toggleTheme] = useTheme();
  const [layout, setLayout] = useLayout();
  const [showResolved, setShowResolved] = useState(false);
  useEffect(() => {
    const off = session.subscribeSelector(
      (state) => [state.repoId, state.query, state.repos, state.branches, state.data, state.error, state.copyPending, state.agent, state.agentError, state.agentBusy],
      () => render((n) => n + 1),
      shallowEqual,
    );
    void session.initialize();
    return () => {
      off();
      session.dispose();
    };
  }, [session]);
  const vm = reviewViewModel(session, showResolved);
  const { repoId, query, repos, branches, data, error, open, repo, agent, agentMode, agentError, agentBusy, bindingMissing } = vm;
  useEffect(() => {
    if (!repoId) return;
    try {
      localStorage.setItem('reviewer.view', JSON.stringify({ repoId, mode: query.mode, base: query.base }));
    } catch {
      /* unavailable */
    }
  }, [repoId, query.mode, query.base]);
  const copyPrompt = () => session.copyPrompt((text) => navigator.clipboard.writeText(text));
  const setQuery = (next: Query) => {
    if (repoId) session.activate(repoId, next);
  };
  if (bindingMissing) return <div class="banner">This review link is missing its reviewer token. Open the original link to resume.</div>;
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
        {agentMode ? (
          <>
            <button class="primary" disabled={!agent || agent.closed || !!agent.activeBatchId || agentBusy || open.length === 0} onClick={() => void session.sendToAgent()}>
              Send to agent ({open.length})
            </button>
            <button disabled={!agent || agent.closed || agentBusy} onClick={() => void session.closeAgentReview()}>Close review</button>
          </>
        ) : <button class="primary" disabled={open.length === 0} onClick={copyPrompt}>Copy as prompt ({open.length})</button>}
      </header>
      {agentMode ? <div class="toolbar">Agent review {agent?.closed ? '· closed' : agent?.activeBatchId ? '· waiting for agent' : '· ready for feedback'} <button onClick={() => void session.refresh()}>Refresh</button></div> : (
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
      <fieldset disabled={agentMode && (!agent || agent.closed)} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <ReviewBody key={`${repoId}:${query.mode}:${query.base ?? ''}:${data?.branch ?? ''}`} session={session} showResolved={showResolved} layout={layout} agent={agent ?? undefined} />
      </fieldset>
    </div>
  );
}
