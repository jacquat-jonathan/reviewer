import { useState } from 'preact/hooks';
import { changesCommentStatus } from '../../../../domain/comment';
import type { Comment } from '../../../../domain/types';
import { useReview } from '../review-context';
import { CommentBox } from './CommentBox';

function CommentItem({ c }: { c: Comment }) {
  const ctx = useReview();
  const [editing, setEditing] = useState(false);
  const a = c.anchor;
  const where = a ? (a.startLine === a.endLine ? `line ${a.startLine}` : `lines ${a.startLine}–${a.endLine}`) : '';
  return (
    <div class={`comment ${c.status}${c.outdated ? ' outdated' : ''}`}>
      <div class="meta">
        {where && <span class="where">{where}</span>}
        {c.status === 'sent' && <span class="badge">sent</span>}
        {c.status === 'resolved' && <span class="badge">resolved</span>}
        {c.outdated && <span class="badge warn">outdated</span>}
        <span class="spacer" />
        {!editing && c.status === 'open' && <button onClick={() => setEditing(true)}>Edit</button>}
        {changesCommentStatus(c.status, 'reopen') && <button onClick={() => ctx.changeStatus([c.id], 'reopen')}>Reopen</button>}
        {changesCommentStatus(c.status, 'resolve') && <button onClick={() => ctx.changeStatus([c.id], 'resolve')}>Resolve</button>}
        <button onClick={() => ctx.deleteComment(c.id)}>Delete</button>
      </div>
      {editing ? (
        <CommentBox
          initial={c.text}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (t) => {
            if (await ctx.editComment(c.id, t)) setEditing(false); // stay open, with the text, if saving failed
          }}
        />
      ) : (
        <div class="text">{c.text}</div>
      )}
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
