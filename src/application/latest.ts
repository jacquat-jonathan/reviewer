/** Tracks the most recent of several async requests, so a slow, older answer can be ignored. */
export function createLatest() {
  let current = 0;
  return {
    /** Call when a request starts. The returned function says whether that request is still the newest. */
    begin(): () => boolean {
      const mine = ++current;
      return () => mine === current;
    },
  };
}
