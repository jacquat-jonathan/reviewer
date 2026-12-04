import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { FileDiff } from '../../../../domain/types';
import { startsOpen, type Placement } from '../../../../application/placement';
import { useReview } from '../review-context';
import { CommentBox } from './CommentBox';
import { CommentThread } from './CommentThread';
import { LazyBody } from './LazyBody';

export const RANGE_HINT = 'Shift-click another + or line number on the same side to extend the range.';

export function fileLabel(f: FileDiff): string {
  if (f.status === 'renamed') return `renamed from ${f.oldPath}`;
  return f.status === 'modified' ? '' : f.status;
}

/** The header, file-level comments, collapse button and lazy body shared by the Unified and Split views. */
export function FileFrame(props: { file: FileDiff; index: number; placement: Placement; children: ComponentChildren }) {
  const { file, index, placement } = props;
  const ctx = useReview();
  const [open, setOpen] = useState(() => startsOpen(file, placement));
  const [composing, setComposing] = useState(false);
  const label = fileLabel(file);
  return (
    <section class="file" id={`file-${index}`}>
      <header class="file-head">
        <span class="path">{file.path}</span>
        {label && <span class="badge">{label}</span>}
        <span class="spacer" />
        <span class="plus">+{file.added}</span>
        <span class="minus">−{file.removed}</span>
        <button class="quiet" onClick={() => setComposing(true)}>Comment on whole file</button>
        {file.hunks.length > 0 && <button onClick={() => setOpen(!open)}>{open ? 'Hide diff' : 'Show diff'}</button>}
      </header>
      {composing && (
        <div class="row-extra pad">
          <CommentBox
            onCancel={() => setComposing(false)}
            onSubmit={async (t) => {
              if (await ctx.addFileComment(file.path, t)) setComposing(false); // stay open, with the text, if saving failed
            }}
          />
        </div>
      )}
      {placement.fileComments.length > 0 && (
        <div class="row-extra pad">
          <CommentThread comments={placement.fileComments} />
        </div>
      )}
      {file.status === 'binary' && <div class="binary-note">Binary file, not shown.</div>}
      {open && file.hunks.length > 0 && <LazyBody>{props.children}</LazyBody>}
      {placement.orphans.length > 0 && (
        <div class="row-extra pad">
          <h4 class="orphan-title">Comments that no longer match the code</h4>
          <CommentThread comments={placement.orphans} />
        </div>
      )}
    </section>
  );
}
