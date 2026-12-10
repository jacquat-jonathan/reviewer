// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { FileList, groupByFolder } from '../../src/adapters/in/preact/components/FileList';
import type { FileDiff } from '../../src/domain/types';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const f = (path: string, status: FileDiff['status'] = 'modified', extra: Partial<FileDiff> = {}): FileDiff =>
  ({ path, hash: 'h', status, added: 1, removed: 0, hunks: [], collapsedByDefault: false, ...extra });

it('groups files by folder in the order they first appear, root files without a folder', () => {
  const groups = groupByFolder([
    { f: f('src/a.ts'), i: 0 }, { f: f('README.md'), i: 1 }, { f: f('src/b.ts'), i: 2 }, { f: f('test/a.test.ts'), i: 3 },
  ]);
  expect(groups.map((g) => [g.folder, g.items.map((x) => x.i)])).toEqual([
    ['src', [0, 2]], ['', [1]], ['test', [3]],
  ]);
});

it('shows review progress as a bar and as text', () => {
  const files = [f('a.ts'), f('b.ts'), f('c.ts'), f('d.ts')];
  render(<FileList files={files} comments={[]} viewed={{ 'a.ts': 'h' }} onViewed={vi.fn()} />);
  const bar = screen.getByRole('progressbar', { name: 'Viewed files' });
  expect(bar.getAttribute('aria-valuenow')).toBe('1');
  expect(bar.getAttribute('aria-valuemax')).toBe('4');
  expect((bar.firstElementChild as HTMLElement).style.width).toBe('25%');
  expect(screen.getByText('1 of 4 viewed')).toBeTruthy();
});

it('shows a full bar for an empty diff instead of dividing by zero', () => {
  render(<FileList files={[]} comments={[]} viewed={{}} onViewed={vi.fn()} />);
  expect((screen.getByRole('progressbar').firstElementChild as HTMLElement).style.width).toBe('0%');
});

it('labels each file with its status letter and folder header', () => {
  render(<FileList
    files={[f('src/new.ts', 'added'), f('src/old.ts', 'deleted'), f('src/x.ts'), f('lib/y.ts', 'renamed', { oldPath: 'src/y.ts' }), f('logo.png', 'binary')]}
    comments={[]} viewed={{}} onViewed={vi.fn()} />);
  const letters = Array.from(document.querySelectorAll('.file-item .status')).map((s) => [s.textContent, s.getAttribute('title')]);
  expect(letters).toEqual([
    ['A', 'Added'], ['D', 'Deleted'], ['M', 'Modified'], ['R', 'Renamed from src/y.ts'], ['B', 'Binary'],
  ]);
  expect(Array.from(document.querySelectorAll('.file-group')).map((g) => g.textContent)).toEqual(['src', 'lib']);
});

it('marks the file being read as the page scrolls', async () => {
  const files = [f('a.ts'), f('b.ts')];
  const sections = files.map((_, i) => {
    const s = document.createElement('section');
    s.className = 'file';
    s.id = `file-${i}`;
    document.body.append(s);
    return s;
  });
  let tops = [0, 500];
  sections.forEach((s, i) => (s.getBoundingClientRect = () => ({ top: tops[i] }) as DOMRect));
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  render(<FileList files={files} comments={[]} viewed={{}} onViewed={vi.fn()} />);
  const current = () => document.querySelector('.file-item.current .name')?.textContent;
  expect(current()).toBe('a.ts');
  expect(screen.getByText('a.ts').closest('a')?.getAttribute('aria-current')).toBe('location');

  tops = [-600, 0];
  fireEvent.scroll(window);
  fireEvent.scroll(window); // one update per frame
  expect(frames).toHaveLength(1);
  expect(current()).toBe('a.ts');
  await act(() => frames.shift()!(0));
  expect(current()).toBe('b.ts');
  expect(screen.getByText('a.ts').closest('a')?.hasAttribute('aria-current')).toBe(false);
  vi.unstubAllGlobals();
});
