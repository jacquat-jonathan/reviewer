import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { CommentStatusAction } from '../domain/comment';
import type { Comment, FileDiff } from '../shared/types';
import type { Draft } from './draft';
import type { Side } from './placement';

export type { Draft };

export type ReviewCtx = {
  comments: Comment[]; // already filtered by "show resolved"
  draft: Draft | null;
  beginDraft(file: FileDiff, side: Side, line: number, extend: boolean): void;
  setDraftText(text: string): void;
  cancelDraft(): void;
  // Every server change resolves true when it worked, false when it failed (the error is shown in the banner).
  submitDraft(text: string): Promise<boolean>;
  addFileComment(path: string, text: string): Promise<boolean>;
  editComment(id: string, text: string): Promise<boolean>;
  deleteComment(id: string): Promise<boolean>;
  changeStatus(ids: string[], action: CommentStatusAction): Promise<boolean>;
};

export const ReviewContext = createContext<ReviewCtx>(null as unknown as ReviewCtx);
export const useReview = () => useContext(ReviewContext);
