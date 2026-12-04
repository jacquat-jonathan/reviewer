# Reviewer

A PR-style review page for local git changes, without a PR. Comment on lines, then copy the comments as a prompt for your AI tool. It never changes the repo you review.

## Install

```sh
cd ~/Developer/reviewer
npm install
npm run build
ln -s ~/Developer/reviewer/bin/review /usr/local/bin/review   # or any folder on your PATH
```

## Use

```sh
review ~/migrosonline/migrosapp        # or run `review` inside a repo
review --help                           # show usage and examples
review . --no-open                      # print the URL, do not open the browser
```

The first run starts the server and keeps the terminal busy (Ctrl-C stops it). Running `review` for another repo while it runs adds that repo to the same page.

Comments and "viewed" ticks are stored in `~/Library/Application Support/reviewer`, never inside the reviewed repo.

## Source layout

| Directory | Responsibility |
| --- | --- |
| `src/domain/` | Review values, comment transitions and rules that can run in memory. |
| `src/application/` | Use cases and the ports they require, including Git access and review persistence. |
| `src/adapters/in/` | HTTP routes, CLI commands and Preact views that drive those operations. |
| `src/adapters/out/` | Git, filesystem, local runtime and HTTP clients that implement external operations. |
| `src/contracts/` | Shared JSON shape checks. HTTP-specific request and response contracts live under `http/`. |
| `src/bootstrap/` | Executable entry points that assemble the use cases and their concrete adapters. |

Keep the domain independent of the application and both layers independent of adapters, HTTP contracts and startup code. Define a port alongside the use case that consumes it. To follow a review read, start at `src/application/review.ts`; the server supplies its Git and storage implementations in `src/bootstrap/server.ts`.

## Develop

```sh
npm run build     # builds the web page used by the CLI smoke test
npm test          # unit and API tests
```

There is no separate dev server for the page: after changing `src/adapters/in/preact`, run `npm run build` and reload. The local API only accepts requests from its own address (`127.0.0.1` or `localhost` on its port), which keeps other web pages from reading your code through the browser.

Drafts are kept in the current browser tab while it remains open. Switching repositories or comparisons preserves each review's drafts for the rest of that session; reloading or closing the tab discards unsaved drafts. Saved comments remain on the server.

## Validation

Use the Node version in `.node-version` and the npm version in `package.json`.
Run `npm ci`, `npx playwright install chromium`, and then `npm run validate`. The command checks TypeScript and
typed Oxlint, verifies the lint rules with fault and control fixtures, builds
the browser app, runs Vitest with V8 coverage, runs StrykerJS mutation testing,
and runs the Playwright scenarios in Chromium. Review domain and application modules cannot import adapters or
platform dependencies. Browser views access network data through the review
session and view models.

The module coverage report is written to `coverage/modules.md`, with exact
counts in `coverage/modules.json` and per-file details in `coverage/`.
GitHub Actions publishes the module table and uploads the coverage and JUnit
reports, StrykerJS reports, Playwright HTML report, and traces retained on failure.
Assign every new production TypeScript file to a module in
`scripts/coverage-modules.json`. Every module must reach at least 90% on
each of statements, branches, functions and lines. The gate compares exact
counts before rounding and includes executable files the test suite never
loads. Metrics with no executable items are marked as not applicable.

### Checking view boundaries and test assertions

Wire the classic HTTP client and the agent client at browser startup. Views
subscribe to session state and call session actions. Keep client imports and
network requests out of views, including new components. Run `npm run lint`
to check production code and `npm run lint:fixtures` to exercise the boundary
with forbidden view imports and an allowed assembly path.

Run `npm run test:mutations` to run StrykerJS with Vitest against the entire
`src/domain/agent-review.ts` and `src/application/agent-review.ts` files. The
campaign runs the agent review, HTTP, and adapter suites. It requires a passing
baseline and an overall mutation score of at least 90%.

Open `reports/mutation.html` to inspect each mutation and the tests that
exercised it. Stryker stops at the first test failure for each mutant. Run
`npm run test:mutations -- --disableBail` to collect additional killing tests.
Use `reports/mutation.json` for the underlying results, including survivors,
uncovered mutations, and timeouts.

The Stryker sandbox omits `tsconfig.json` because its config rewriter calls a
legacy TypeScript API that TypeScript 7 no longer exports. Vitest transpiles
the agent suites, and `npm run typecheck` checks the project with its root config.

## Agent reviews

Start an agent review from its Git checkout and share the reviewer URL printed
on stderr. The URL contains the reviewer credential in its fragment. Use a
different Git worktree for each agent making independent changes.

```sh
review --agent join . --wait
review --agent wait REVIEW_ID
review --agent submit REVIEW_ID --batch BATCH_ID --replies ./replies.json --wait
```

The browser sends the selected open comments as a batch. A waiting agent receives
one JSON line on stdout, with `kind: "batch"`, the review, batch and revision IDs,
and an absolute `feedbackPath`. The feedback file contains the comments and their
anchors as they were when the reviewer sent the batch. It stays available until
the agent submits that batch, and the local file remains available afterwards.

A reply file is a JSON array of entries such as
`{"commentId":"THREAD_ID","text":"Updated the error message."}`. Use `[]` to
publish a new checkout revision without changing comment statuses. Replies to
still-current threads mark them answered. The reviewer can resolve or reopen
them. Replaying an identical submission returns the original revision, while
a different submission for that batch returns a conflict.

Each wait writes only its batch or terminal `{"kind":"closed","reviewId":"..."}`
to stdout. An interrupted wait exits nonzero and can be resumed with the same
review ID. The local daemon stays active. Agent credentials, feedback files and
versioned review sessions live under the Reviewer data directory, outside the
checkout by default. Classic review data retains its existing format and does
not need migration.

Run `review --agent --help` or add `--help` to a subcommand for its arguments,
options and output.
