import { describe, it, expect } from 'vitest';
import { createLatest } from '../../src/application/latest';

describe('createLatest', () => {
  it('only the most recent request is current', () => {
    const latest = createLatest();
    const first = latest.begin();
    const second = latest.begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });

  it('a request stays current until a newer one begins', () => {
    const latest = createLatest();
    const a = latest.begin();
    expect(a()).toBe(true);
    expect(a()).toBe(true);
    latest.begin();
    expect(a()).toBe(false);
  });
});
