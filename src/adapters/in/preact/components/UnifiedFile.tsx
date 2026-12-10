import { Fragment } from 'preact';
import type { FileDiff, Line } from '../../../../domain/types';
import { highlightLine } from '../highlight';
import { markRanges, wordHighlights } from '../wordDiff';
import { describeDraft, inDraftRange } from '../../../../application/draft';
import { lineKey, placeComments, type Placement } from '../../../../application/placement';
import { useReview } from '../review-context';
import { CommentBox } from './CommentBox';
import { CommentThread } from './CommentThread';
import { FileFrame, RANGE_HINT } from './FileFrame';
import { LineAction } from './LineAction';
import { useHiddenLines } from './HiddenLines';
import type { ViewedProps } from './DiffView';

const SIGN = { add: '+', del: '−', context: '' } as const;

/** Lines that were hidden between hunks: shown like context, but not commentable (they are not in the diff). */
function hiddenRows(path: string) {
  return (lines: Line[]) =>
    lines.map((l) => (
      <div key={l.newNo} class="row context revealed">
        <span class="no">{l.oldNo}</span>
        <span class="no">{l.newNo}</span>
        <span class="sign" />
        <code class="code" dangerouslySetInnerHTML={{ __html: highlightLine(path, l.text.replace(/\r$/, '')) || ' ' }} />
      </div>
    ));
}

function DiffTable({ file, placement }: { file: FileDiff; placement: Placement }) {
  const ctx = useReview();
  const d = ctx.draft;
  const hidden = useHiddenLines(file);
  const rows = hiddenRows(file.path);
  return (
    <div class="diff">
      {file.hunks.map((h, i) => {
        const words = wordHighlights(h);
        return (
        <div key={i}>
          {hidden(i, rows)}
          <div class="hunk-head">{h.header}</div>
          {h.lines.map((l, j) => {
            const threads = [
              ...(l.oldNo !== undefined ? placement.byLine[lineKey('old', l.oldNo)] ?? [] : []),
              ...(l.newNo !== undefined ? placement.byLine[lineKey('new', l.newNo)] ?? [] : []),
            ];
            const draftHere = !!d && d.path === file.path && (d.side === 'old' ? l.oldNo === d.end : l.newNo === d.end);
            const selected =
              (l.newNo !== undefined && inDraftRange(d, file.path, 'new', l.newNo)) ||
              (l.oldNo !== undefined && inDraftRange(d, file.path, 'old', l.oldNo));
            return (
              <Fragment key={j}>
                <div class={`row ${l.kind}${selected ? ' selected' : ''}`}>
                  {l.newNo !== undefined ? (
                    <LineAction file={file} side="new" no={l.newNo} />
                  ) : (
                    l.oldNo !== undefined && <LineAction file={file} side="old" no={l.oldNo} />
                  )}
                  <span class={`no${l.oldNo !== undefined ? ' clickable' : ''}`} title="Comment on this line (shift-click to extend)"
                    onClick={(e) => l.oldNo !== undefined && ctx.beginDraft(file, 'old', l.oldNo, e.shiftKey)}>{l.oldNo ?? ''}</span>
                  <span class={`no${l.newNo !== undefined ? ' clickable' : ''}`} title="Comment on this line (shift-click to extend)"
                    onClick={(e) => l.newNo !== undefined && ctx.beginDraft(file, 'new', l.newNo, e.shiftKey)}>{l.newNo ?? ''}</span>
                  <span class="sign">{SIGN[l.kind]}</span>
                  <code class="code" dangerouslySetInnerHTML={{ __html: markRanges(highlightLine(file.path, l.text.replace(/\r$/, '')), words.get(l) ?? []) || ' ' }} />
                </div>
                {threads.length > 0 && <div class="row-extra"><CommentThread comments={threads} /></div>}
                {draftHere && (
                  <div class="row-extra">
                    <CommentBox heading={describeDraft(d!)} hint={RANGE_HINT} notice={d?.notice} initial={d?.text} onTextChange={ctx.setDraftText} onCancel={ctx.cancelDraft} onSubmit={(t) => ctx.submitDraft(t)} />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
        );
      })}
      {hidden(file.hunks.length, rows)}
    </div>
  );
}

export function UnifiedFile({ file, index, viewedState }: { file: FileDiff; index: number; viewedState?: ViewedProps }) {
  const ctx = useReview();
  const placement = placeComments(file, ctx.comments);
  return (
    <FileFrame file={file} index={index} placement={placement} viewedState={viewedState}>
      <DiffTable file={file} placement={placement} />
    </FileFrame>
  );
}
