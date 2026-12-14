import type { Comment, CommentStatus } from './types';

export type CommentInput = Pick<Comment, 'scope' | 'text' | 'anchor' | 'path' | 'parentId'>;

const statusTransitions = {
  open: { confirmCopy: 'sent', resolve: 'resolved', reopen: 'open' },
  sent: { confirmCopy: 'sent', resolve: 'resolved', reopen: 'open' },
  answered: { confirmCopy: 'answered', resolve: 'resolved', reopen: 'open' },
  resolved: { confirmCopy: 'resolved', resolve: 'resolved', reopen: 'open' },
} satisfies Record<CommentStatus, Record<string, CommentStatus>>;

export type CommentStatusAction = keyof (typeof statusTransitions)['open'];
export type CommentCommand =
  | { type: CommentStatusAction }
  | { type: 'edit'; text: string }
  | { type: 'delete' }
  | { type: 'answer' };

export type CommentResult =
  | { kind: 'updated' | 'unchanged'; comment: Comment }
  | { kind: 'deleted' | 'missing' };

export function createComment(input: CommentInput, identity: Pick<Comment, 'id' | 'createdAt'>): Comment {
  return { ...input, ...identity, status: 'open', outdated: false };
}

export function changesCommentStatus(status: CommentStatus, action: CommentStatusAction): boolean {
  return statusTransitions[status][action] !== status;
}

export function applyCommentCommand(comment: Comment | undefined, command: CommentCommand): CommentResult {
  if (!comment) return { kind: 'missing' };
  if (command.type === 'delete') return { kind: 'deleted' };

  if (command.type === 'edit') {
    return command.text === comment.text
      ? { kind: 'unchanged', comment }
      : { kind: 'updated', comment: { ...comment, text: command.text } };
  }

  const status = command.type === 'answer'
    ? (comment.status === 'sent' ? 'answered' : comment.status)
    : statusTransitions[comment.status][command.type];
  return status === comment.status
    ? { kind: 'unchanged', comment }
    : { kind: 'updated', comment: { ...comment, status } };
}
