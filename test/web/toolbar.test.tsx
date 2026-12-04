// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Toolbar } from '../../src/adapters/in/preact/components/Toolbar';
afterEach(cleanup);
it('switches repository and comparison, selects a base, adds a repository and refreshes', async () => {
  const onRepo = vi.fn(); const onQuery = vi.fn(); const onAddRepo = vi.fn(async () => {}); const onRefresh = vi.fn();
  const props = { repos: [{ id: 'one', name: 'One', path: '/one' }, { id: 'two', name: 'Two', path: '/two' }], repoId: 'one', query: { mode: 'uncommitted' as const }, branches: { local: ['main'], remote: ['origin/main'], defaultBase: 'main' }, onRepo, onQuery, onAddRepo, onRefresh };
  const view = render(<Toolbar {...props} />);
  fireEvent.change(screen.getByLabelText('Repo'), { target: { value: 'two' } }); expect(onRepo).toHaveBeenCalledWith('two');
  fireEvent.click(screen.getByText('Branch vs base')); expect(onQuery).toHaveBeenCalledWith({ mode: 'branch', base: 'main' });
  view.rerender(<Toolbar {...props} query={{ mode: 'branch', base: 'main' }} />);
  fireEvent.change(screen.getByLabelText('Base'), { target: { value: 'origin/main' } }); expect(onQuery).toHaveBeenLastCalledWith({ mode: 'branch', base: 'origin/main' });
  fireEvent.click(screen.getByText('Uncommitted vs HEAD')); expect(onQuery).toHaveBeenLastCalledWith({ mode: 'uncommitted' });
  const path = screen.getByPlaceholderText('Add repo by path…');
  fireEvent.input(path, { target: { value: '/new' } }); fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(onAddRepo).toHaveBeenCalledWith('/new'));
  await waitFor(() => expect((path as HTMLInputElement).value).toBe(''));
  fireEvent.click(screen.getByText('Refresh')); expect(onRefresh).toHaveBeenCalledOnce();
});
it('does not invent a base when branches are unavailable', () => {
  const onQuery = vi.fn();
  render(<Toolbar repos={[]} repoId={null} query={{ mode: 'uncommitted' }} branches={null} onRepo={vi.fn()} onQuery={onQuery} onAddRepo={vi.fn()} onRefresh={vi.fn()} />);
  fireEvent.click(screen.getByText('Branch vs base'));
  expect(onQuery).toHaveBeenCalledWith({ mode: 'branch', base: undefined });
});
