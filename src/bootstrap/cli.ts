import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createCli } from '../adapters/in/cli/review-cli';
import { assertGitRepo } from '../adapters/out/git/git';
import { createLocalReview } from '../adapters/out/local/review-runtime';
import { createApp } from './server';

export { defaultDataDir, PREFERRED_PORT } from '../adapters/out/local/review-runtime';
export type { ReviewOptions, ReviewResult } from '../application/review-launch';

export const review = createLocalReview({ createApp, assertGitRepo });
export const runCli = createCli(review);

try {
  if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) void runCli();
} catch {
  /* not run as a script */
}
