import { randomUUID, createHash } from 'node:crypto';
import { getEventListeners } from 'node:events';
import { expect, it, vi } from 'vitest';
import { createAgentReviews } from '../src/application/agent-review';
import type { ReviewSession } from '../src/domain/agent-review';

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function harness() {
  const data = new Map<string, ReviewSession>();
  let token = 0;
  let patch = 'initial patch';
  const capture = vi.fn(async () => ({ patch, branch: 'main', files: [] }));
  const load = vi.fn(async (id: string) => structuredClone(data.get(id)));
  const save = vi.fn(async (review: ReviewSession) => { data.set(review.id, structuredClone(review)); });
  const create = (pendingTransactions = new Map<string, Promise<unknown>>()) => createAgentReviews({
    pendingTransactions,
    storage: { load, save },
    capture,
    reanchor: comment => comment,
    newId: randomUUID,
    issueToken: () => `token-${++token}`,
    digest: value => createHash('sha256').update(value).digest('hex'),
    now: () => '2026-01-01T00:00:00.000Z',
    waitMs: 1_000,
  });
  return { create, capture, load, save, data, setPatch(next: string) { patch = next; } };
}

it('replays one immutable batch across restart and an identical submission without recapturing Git', async () => {
  const setup = harness();
  const first = setup.create();
  const { reviewId, reviewerToken, agentToken } = await first.join('repo', '/repo');
  expect(setup.capture).toHaveBeenCalledTimes(1);
  expect(await first.inspect(reviewId, reviewerToken)).toMatchObject({
    id: reviewId, repoId: 'repo', closed: false, activeBatchId: null, revisions: [{ branch: 'main' }], replies: [],
  });
  const a = await first.addComment(reviewId, reviewerToken, { scope: 'overall', text: 'Improve the copy' });
  const b = await first.addComment(reviewId, reviewerToken, { scope: 'overall', text: 'Clarify the name' });
  setup.setPatch('reviewed patch');
  const publication = await first.send(reviewId, reviewerToken, [a.id, b.id]);
  expect(await first.send(reviewId, reviewerToken, [b.id, a.id])).toEqual(publication);
  await expect(first.send(reviewId, reviewerToken, [a.id])).rejects.toMatchObject({
    kind: 'conflict', message: 'The agent must submit the current batch before another can be sent',
  });
  expect(setup.capture).toHaveBeenCalledTimes(2);
  setup.setPatch('new checkout');
  const restarted = setup.create();
  const lifetime = new AbortController();
  const expected = { kind: 'batch', reviewId, batch: { id: publication.batchId, revisionId: publication.revisionId, comments: [a, b] } };
  expect(await restarted.wait(reviewId, agentToken, lifetime.signal)).toEqual(expected);
  expect(await restarted.wait(reviewId, agentToken, lifetime.signal)).toEqual(expected);
  expect(setup.data.get(reviewId)?.batches[0].delivered).toBe(true);
  await restarted.changeComments(reviewId, reviewerToken, [b.id], { type: 'reopen' });
  await restarted.changeComments(reviewId, reviewerToken, [b.id], { type: 'edit', text: 'New draft' });
  const replies = [{ commentId: a.id, text: 'Updated' }, { commentId: b.id, text: 'Renamed' }];
  const submitted = await restarted.submit(reviewId, agentToken, publication.batchId, replies);
  const replay = await setup.create().submit(reviewId, agentToken, publication.batchId, [...replies].reverse());
  expect(replay).toEqual(submitted);
  expect(setup.capture).toHaveBeenCalledTimes(3);
  await expect(restarted.submit(reviewId, agentToken, publication.batchId, [])).rejects.toMatchObject({ kind: 'conflict' });
  expect((await restarted.snapshot(reviewId, reviewerToken)).comments).toEqual([
    { ...a, status: 'answered' }, { ...b, status: 'open', text: 'New draft' },
  ]);
  expect(setup.data.get(reviewId)?.revisions.map(item => item.patch)).toEqual(['initial patch', 'reviewed patch', 'new checkout']);
  expect((await restarted.inspect(reviewId, reviewerToken)).replies).toEqual(expect.arrayContaining(replies.map(reply => expect.objectContaining({
    ...reply, author: 'agent', batchId: publication.batchId, revisionId: submitted.revisionId,
  }))));
});

it('guards concurrent waits, aborts only the waiting client, and publishes after a durable transaction', async () => {
  const setup = harness();
  const service = setup.create();
  const { reviewId, reviewerToken, agentToken } = await service.join('repo', '/repo');
  await expect(service.wait(reviewId, reviewerToken, new AbortController().signal)).rejects.toMatchObject({ kind: 'forbidden' });
  const lifetime = new AbortController();
  const starting = setup.load.mock.calls.length;
  const waiting = service.wait(reviewId, agentToken, lifetime.signal);
  await vi.waitFor(() => expect(setup.load.mock.calls.length).toBeGreaterThan(starting + 1));
  await expect(service.wait(reviewId, agentToken, new AbortController().signal)).rejects.toMatchObject({
    kind: 'conflict', message: 'Another agent is already waiting for this review',
  });
  lifetime.abort();
  await expect(waiting).resolves.toEqual({ kind: 'pending' });

  const comment = await service.addComment(reviewId, reviewerToken, { scope: 'overall', text: 'Keep this' });
  const baseline = setup.load.mock.calls.length;
  const resumed = service.wait(reviewId, agentToken, new AbortController().signal);
  await vi.waitFor(() => expect(setup.load.mock.calls.length).toBeGreaterThan(baseline + 1));
  setup.save.mockRejectedValueOnce(new Error('disk unavailable'));
  await expect(service.send(reviewId, reviewerToken, [comment.id])).rejects.toThrow('disk unavailable');
  expect(await service.inspect(reviewId, reviewerToken)).toMatchObject({ activeBatchId: null });
  const sent = await service.send(reviewId, reviewerToken, [comment.id]);
  await expect(resumed).resolves.toMatchObject({ kind: 'batch', batch: { id: sent.batchId, comments: [comment] } });
});

it('rejects cross-review credentials and replies, then closes a resumed wait', async () => {
  const setup = harness();
  const service = setup.create();
  const a = await service.join('same-repo', '/repo');
  const b = await service.join('same-repo', '/repo');
  const thread = await service.addComment(a.reviewId, a.reviewerToken, { scope: 'overall', text: 'A' });
  const other = await service.addComment(b.reviewId, b.reviewerToken, { scope: 'overall', text: 'B' });
  const first = await service.send(a.reviewId, a.reviewerToken, [thread.id]);
  const second = await service.send(b.reviewId, b.reviewerToken, [other.id]);

  await expect(service.submit(a.reviewId, b.agentToken, first.batchId, [])).rejects.toMatchObject({ kind: 'forbidden' });
  await expect(service.submit(a.reviewId, a.agentToken, second.batchId, [])).rejects.toMatchObject({
    kind: 'missing', message: 'Unknown batch',
  });
  await expect(service.submit(a.reviewId, a.agentToken, first.batchId, [{ commentId: other.id, text: 'wrong thread' }]))
    .rejects.toMatchObject({ kind: 'invalid' });
  await expect(service.submit(a.reviewId, a.agentToken, first.batchId, [
    { commentId: thread.id, text: 'one' }, { commentId: thread.id, text: 'two' },
  ])).rejects.toMatchObject({ kind: 'invalid' });
  await expect(service.close(a.reviewId, a.agentToken)).rejects.toMatchObject({ kind: 'forbidden' });
  await service.submit(a.reviewId, a.agentToken, first.batchId, []);
  expect((await service.snapshot(a.reviewId, a.reviewerToken)).comments).toEqual([{ ...thread, status: 'sent' }]);
  expect((await service.inspect(b.reviewId, b.reviewerToken)).activeBatchId).toBe(second.batchId);

  const baseline = setup.load.mock.calls.length;
  const waiting = service.wait(a.reviewId, a.agentToken, new AbortController().signal);
  await vi.waitFor(() => expect(setup.load.mock.calls.length).toBeGreaterThan(baseline + 1));
  expect(await service.close(a.reviewId, a.reviewerToken)).toEqual({ closed: true });
  await expect(waiting).resolves.toEqual({ kind: 'closed', reviewId: a.reviewId });
  expect(await service.close(a.reviewId, a.reviewerToken)).toEqual({ closed: true });
  await expect(service.addComment(a.reviewId, a.reviewerToken, { scope: 'overall', text: 'late' }))
    .rejects.toMatchObject({ kind: 'conflict' });
});

it('records a late reply without marking an edited sent thread answered', async () => {
  const setup = harness();
  const service = setup.create();
  const { reviewId, reviewerToken, agentToken } = await service.join('repo', '/repo');
  const thread = await service.addComment(reviewId, reviewerToken, { scope: 'overall', text: 'Original question' });
  const sent = await service.send(reviewId, reviewerToken, [thread.id]);
  const edited = { ...thread, status: 'sent', text: 'Updated question' };
  expect(await service.changeComments(reviewId, reviewerToken, [thread.id], { type: 'edit', text: edited.text }))
    .toEqual([edited]);

  expect(await service.wait(reviewId, agentToken, new AbortController().signal)).toEqual({
    kind: 'batch', reviewId, batch: { id: sent.batchId, revisionId: sent.revisionId, comments: [thread] },
  });
  const reply = { commentId: thread.id, text: 'Answer to the original question' };
  const submitted = await service.submit(reviewId, agentToken, sent.batchId, [reply]);

  expect((await service.snapshot(reviewId, reviewerToken)).comments).toEqual([edited]);
  expect((await service.inspect(reviewId, reviewerToken)).replies).toEqual([
    { ...reply, id: expect.any(String), author: 'agent', batchId: sent.batchId, revisionId: submitted.revisionId },
  ]);
});

it('releases each review transaction queue when its last write settles', async () => {
  const setup = harness();
  const pending = new Map<string, Promise<unknown>>();
  const service = setup.create(pending);
  const first = await service.join('first', '/first');
  const second = await service.join('second', '/second');
  const originalSave = setup.save.getMockImplementation()!;
  const firstSave = deferred();
  const lastSave = deferred();
  const otherSave = deferred();
  setup.save.mockImplementation(async review => {
    const lastText = review.comments.at(-1)?.text;
    if (lastText === 'First write') await firstSave.promise;
    if (lastText === 'Last write') await lastSave.promise;
    if (lastText === 'Other review') await otherSave.promise;
    await originalSave(review);
  });

  const add = (review: typeof first, text: string) =>
    service.addComment(review.reviewId, review.reviewerToken, { scope: 'overall', text });
  const started = add(first, 'First write');
  const queued = add(first, 'Last write');
  const other = add(second, 'Other review');
  const failure = expect(queued).rejects.toThrow('disk unavailable');
  try {
    expect(new Set(pending.keys())).toEqual(new Set([first.reviewId, second.reviewId]));
    firstSave.resolve();
    await expect(started).resolves.toMatchObject({ text: 'First write' });
    expect(new Set(pending.keys())).toEqual(new Set([first.reviewId, second.reviewId]));

    otherSave.resolve();
    await expect(other).resolves.toMatchObject({ text: 'Other review' });
    expect([...pending.keys()]).toEqual([first.reviewId]);

    lastSave.reject(new Error('disk unavailable'));
    await failure;
    expect(pending.size).toBe(0);
    await expect(add(first, 'Retry')).resolves.toMatchObject({ text: 'Retry' });
    expect(pending.size).toBe(0);
    expect(setup.data.get(first.reviewId)?.comments.map(comment => comment.text)).toEqual(['First write', 'Retry']);
  } finally {
    firstSave.resolve();
    lastSave.resolve();
    otherSave.resolve();
    await Promise.allSettled([started, queued, other, failure]);
  }
});

it('detaches the abort listener while the pending delivery is still reading storage', async () => {
  const setup = harness();
  const service = setup.create();
  const { reviewId, agentToken, reviewerToken } = await service.join('repo', '/repo');
  const initialLoad = setup.load.getMockImplementation()!;
  const deliveryStarted = deferred();
  const allowDelivery = deferred();
  setup.load.mockImplementationOnce(initialLoad).mockImplementationOnce(async id => {
    deliveryStarted.resolve();
    await allowDelivery.promise;
    return initialLoad(id);
  });

  const lifetime = new AbortController();
  const waiting = service.wait(reviewId, agentToken, lifetime.signal);
  try {
    await deliveryStarted.promise;
    expect(getEventListeners(lifetime.signal, 'abort')).toHaveLength(1);
    lifetime.abort();
    expect(getEventListeners(lifetime.signal, 'abort')).toHaveLength(0);
  } finally {
    allowDelivery.resolve();
    await expect(waiting).resolves.toEqual({ kind: 'pending' });
  }

  const replacement = new AbortController();
  const next = service.wait(reviewId, agentToken, replacement.signal);
  const closed = await service.close(reviewId, reviewerToken);
  await expect(next).resolves.toEqual({ kind: 'closed', reviewId });
  expect(closed).toEqual({ closed: true });
  expect(getEventListeners(replacement.signal, 'abort')).toHaveLength(0);
});
