import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createReviewUseCases, type ReviewStorage } from '../application/review';
import { createHttpServer } from '../adapters/in/http/server';
import { createSubscriptions, type StartWatch } from '../adapters/in/http/subscriptions';
import { createRegistry } from '../adapters/out/filesystem/registry';
import { createStore } from '../adapters/out/filesystem/store';
import { watchRepo } from '../adapters/out/filesystem/watch';
import { assertGitRepo, reviewGit } from '../adapters/out/git/git';

export function createApp(opts: {
  dataDir: string;
  webDir?: string;
  storage?: ReviewStorage;
  startWatch?: StartWatch;
}) {
  const webDir = opts.webDir ?? resolve(import.meta.dirname, '../../dist/web');
  const reviews = createReviewUseCases(reviewGit, opts.storage ?? createStore(opts.dataDir), () => ({
    id: randomUUID(), createdAt: new Date().toISOString(),
  }));
  const registry = createRegistry(opts.dataDir, assertGitRepo);
  const subscriptions = createSubscriptions(
    opts.startWatch ?? ((path, notify) => watchRepo(path, notify, 300, (error) => console.error('reviewer: watcher:', error))),
    (error) => console.error('reviewer: could not close watcher:', error),
  );
  return createHttpServer({ webDir, reviews, registry, subscriptions });
}
