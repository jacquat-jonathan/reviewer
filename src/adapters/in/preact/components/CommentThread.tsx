import { changesCommentStatus } from '../../../../domain/comment';
import type { Comment } from '../../../../domain/types';
import { useReview } from '../review-context';
import { CommentBox } from './CommentBox';
import { Markdown } from './Markdown';

/** Where a comment points: its line or lines (marked when on the old side), the whole file, or the change. */
export function commentPlace(c: Comment): string {
  const a = c.anchor;
  if (a) {
    const lines = a.startLine === a.endLine ? `Line ${a.startLine}` : `Lines ${a.startLine}–${a.endLine}`;
    return a.side === 'old' ? `${lines} (old)` : lines;
  }
  if (c.scope === 'file') return 'Whole file';
  return c.scope === 'overall' ? 'General' : '';
}

function CommentItem({ c }: { c: Comment }) {
  const ctx = useReview();
  const key = `edit:${c.id}`;
  const editing = ctx.textDrafts[key];
  const where = commentPlace(c);
  return (
    <div class={`comment ${c.status}${c.outdated ? ' outdated' : ''}`}>
      <div class="meta">
        {where && <span class="where">{where}</span>}
        {c.status === 'sent' && <span class="badge">sent</span>}
        {c.status === 'answered' && <span class="badge">answered</span>}
        {c.status === 'resolved' && <span class="badge">resolved</span>}
        {c.outdated && <span class="badge warn">outdated</span>}
        <span class="spacer" />
        {!editing && c.status === 'open' && <button onClick={() => { ctx.openTextDraft(key); ctx.setTextDraft(key, c.text); }}>Edit</button>}
        {changesCommentStatus(c.status, 'reopen') && <button onClick={() => ctx.changeStatus([c.id], 'reopen')}>Reopen</button>}
        {changesCommentStatus(c.status, 'resolve') && <button onClick={() => ctx.changeStatus([c.id], 'resolve')}>Resolve</button>}
        <button class="danger" onClick={() => ctx.deleteComment(c.id)}>Delete</button>
      </div>
      {editing ? (
        <CommentBox
          initial={editing.text}
          onTextChange={(text) => ctx.setTextDraft(key, text)}
          submitLabel="Save"
          onCancel={() => ctx.cancelTextDraft(key)}
          onSubmit={async (t) => {
            await ctx.editComment(c.id, t);
          }}
        />
      ) : (
        <Markdown class="text md" text={c.text} />
      )}
      {ctx.replies?.filter((reply) => reply.commentId === c.id).map((reply) => (
        <div class="agent-reply" key={reply.id}><strong>Agent</strong><Markdown class="text md" text={reply.text} /></div>
      ))}
    </div>
  );
}

export function CommentThread({ comments }: { comments: Comment[] }) {
  return (
    <div class="thread">
      {comments.map((c) => (
        <CommentItem key={c.id} c={c} />
      ))}
    </div>
  );
}
