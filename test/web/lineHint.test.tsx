// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/preact';
import { LineHint } from '../../src/adapters/in/preact/components/LineHint';

afterEach(cleanup);

describe('LineHint', () => {
  it('tells the reviewer how to comment on a line and on a range', () => {
    render(<LineHint />);
    expect(screen.getByText(/Hover a line and click \+ to comment/)).toBeTruthy();
    expect(screen.getByText(/Shift-click another line to select a range/)).toBeTruthy();
    expect(screen.getByText(/for keyboard shortcuts/).querySelector("kbd")?.textContent).toBe("?");
  });
});
