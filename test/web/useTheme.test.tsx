// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { useTheme } from '../../src/adapters/in/preact/useTheme';

function Probe() {
  const [theme, toggle] = useTheme();
  return <button onClick={toggle}>{theme}</button>;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'dark'; // what index.html sets from the system preference
});
afterEach(cleanup);

describe('useTheme', () => {
  it('does not store the theme the system chose on first load, so the page keeps following the system', () => {
    render(<Probe />);
    expect(screen.getByRole('button').textContent).toBe('dark');
    expect(localStorage.getItem('reviewer.theme')).toBeNull();
  });

  it('stores the theme only once the reviewer toggles it', () => {
    render(<Probe />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('reviewer.theme')).toBe('light');
  });
});

it('defaults to light without an initial theme and toggles even if storage is unavailable', () => {
  delete document.documentElement.dataset.theme;
  const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage unavailable', 'SecurityError');
  });
  try {
    render(<Probe />);
    expect(screen.getByRole('button').textContent).toBe('light');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('reviewer.theme')).toBeNull();
  } finally {
    save.mockRestore();
  }
});
