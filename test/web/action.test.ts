import { describe, it, expect, vi } from 'vitest';
import { runAction } from '../../src/application/action';

describe('runAction', () => {
  it('returns true and reloads after a successful action', async () => {
    const after = vi.fn(async () => undefined);
    const onError = vi.fn();
    expect(await runAction(async () => 'done', after, onError)).toBe(true);
    expect(after).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('returns false, reports the message and does not reload when the action fails', async () => {
    const after = vi.fn(async () => undefined);
    const onError = vi.fn();
    const ok = await runAction(async () => { throw new Error('server said no'); }, after, onError);
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledWith('server said no');
    expect(after).not.toHaveBeenCalled();
  });

  it('returns false when the reload itself fails', async () => {
    const onError = vi.fn();
    const ok = await runAction(async () => undefined, async () => { throw new Error('reload failed'); }, onError);
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledWith('reload failed');
  });
});
