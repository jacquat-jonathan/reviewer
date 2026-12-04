import type { CommentInput } from '../domain/comment';
import type { Anchor } from '../domain/types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isNonemptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isLineNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isAnchor(value: unknown): value is Anchor {
  if (!isRecord(value)) return false;
  const { path, side, startLine, endLine, code } = value;
  return isNonemptyString(path) && (side === 'old' || side === 'new')
    && isLineNumber(startLine) && isLineNumber(endLine) && endLine >= startLine
    && Array.isArray(code) && code.length === endLine - startLine + 1
    && code.every((line: unknown) => typeof line === 'string');
}

export function decodeCommentInput(value: Record<string, unknown>): CommentInput | undefined {
  const { scope, text, anchor, path } = value;
  if (typeof text !== 'string') return;
  if (scope === 'overall' && path === undefined && anchor === undefined) return { scope, text };
  if (scope === 'file' && isNonemptyString(path) && anchor === undefined) return { scope, text, path };
  if (scope === 'line' && path === undefined && isAnchor(anchor)) return { scope, text, anchor };
}
