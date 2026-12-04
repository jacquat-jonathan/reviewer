/** Run a change against the server, then re-read the page's data. Resolves true only when both worked, so
 *  callers can keep a comment box open (with its text) when the save failed. */
export async function runAction(
  fn: () => Promise<unknown>,
  after: () => Promise<unknown>,
  onError: (message: string) => void,
): Promise<boolean> {
  try {
    await fn();
    await after();
    return true;
  } catch (e) {
    onError(e instanceof Error ? e.message : String(e));
    return false;
  }
}
