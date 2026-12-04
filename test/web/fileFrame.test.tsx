// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import { FileFrame } from '../../src/adapters/in/preact/components/FileFrame';
import { ReviewContext, type ReviewCtx } from '../../src/adapters/in/preact/review-context';
import type { FileDiff } from '../../src/domain/types';

afterEach(cleanup);

const file: FileDiff = { path: 'A.kt', status: 'modified', added: 1, removed: 0, hunks: [], collapsedByDefault: false, hash: 'h' };
const noPlacement = { byLine: {}, fileComments: [], orphans: [] };

function ctxWith(addFileComment: ReviewCtx['addFileComment']): ReviewCtx {
  return {
    comments: [], draft: null, beginDraft: vi.fn(), setDraftText: vi.fn(), cancelDraft: vi.fn(),
    submitDraft: vi.fn(async () => true), addFileComment, editComment: vi.fn(async () => true),
    deleteComment: vi.fn(async () => true), changeStatus: vi.fn(async () => true),
  };
}

function open(addFileComment: ReviewCtx['addFileComment']) {
  Element.prototype.scrollIntoView = vi.fn();
  render(
    <ReviewContext.Provider value={ctxWith(addFileComment)}>
      <FileFrame file={file} index={0} placement={noPlacement}><div /></FileFrame>
    </ReviewContext.Provider>,
  );
  fireEvent.click(screen.getByText('Comment on whole file'));
  fireEvent.input(screen.getByRole('textbox'), { target: { value: 'my comment' } });
  fireEvent.click(screen.getByText('Add comment'));
}

describe('file comment box', () => {
  it('stays open with the typed text when saving fails', async () => {
    const add = vi.fn(async () => false);
    open(add);
    await waitFor(() => expect(add).toHaveBeenCalledWith('A.kt', 'my comment'));
    await new Promise((r) => setTimeout(r, 20));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('my comment');
  });

  it('closes after a successful save', async () => {
    const add = vi.fn(async () => true);
    open(add);
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  });
});

describe('file comment button', () => {
  it('is quiet and says it covers the whole file, so line comments stay the main action', () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(
      <ReviewContext.Provider value={ctxWith(vi.fn(async () => true))}>
        <FileFrame file={file} index={0} placement={noPlacement}><div /></FileFrame>
      </ReviewContext.Provider>,
    );
    expect(screen.getByText('Comment on whole file').className).toContain('quiet');
  });
});
