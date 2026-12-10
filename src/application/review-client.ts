import type { CommentStatusAction } from '../domain/comment';
import type { Comment } from '../domain/types';
import type { Branches, DiffResponse, NewComment, Query, RepoInfo } from './review-model';

export type SessionClient = {
  repos(): Promise<RepoInfo[]>;
  addRepo(path: string): Promise<{ id: string }>;
  branches(id: string): Promise<Branches>;
  diff(id: string, query: Query): Promise<DiffResponse>;
  /** The lines of a working-tree file. Missing where the diff is a snapshot the working tree may no longer match. */
  fileLines?(id: string, path: string): Promise<{ lines: string[] }>;
  addComment(id: string, query: Query, comment: NewComment): Promise<Comment>;
  editComment(id: string, query: Query, commentId: string, text: string): Promise<Comment | null>;
  deleteComment(id: string, query: Query, commentId: string): Promise<{ ok: true }>;
  changeCommentStatus(id: string, query: Query, ids: string[], action: CommentStatusAction): Promise<{ ok: true }>;
  setViewed(id: string, query: Query, path: string, hash: string | null): Promise<{ ok: true }>;
  subscribe(id: string, onChange: () => void): () => void;
};
