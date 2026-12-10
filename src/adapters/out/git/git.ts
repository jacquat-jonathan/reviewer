import { execFile } from 'node:child_process';
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { ReviewerError } from '../../../application/review-errors';
import type { ReviewGit } from '../../../application/review';
import type { Mode } from '../../../domain/types';
import { parseDiff } from './parse';

export { ReviewerError } from '../../../application/review-errors';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

type RunResult = { code: number; stdout: string; stderr: string };

function run(repo: string, args: string[], okCodes: number[] = [0]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', ...args],
      { cwd: repo, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 512 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        const code = err ? ((err as NodeJS.ErrnoException & { code?: number | string }).code as number | string) : 0;
        if (!err) return resolve({ code: 0, stdout, stderr });
        if (typeof code === 'number' && okCodes.includes(code)) return resolve({ code, stdout, stderr });
        reject(Object.assign(new Error(stderr || err.message), { gitCode: code }));
      },
    );
  });
}

export async function assertGitRepo(repo: string): Promise<void> {
  try {
    const r = await run(repo, ['rev-parse', '--is-inside-work-tree']);
    if (r.stdout.trim() === 'true') return;
  } catch {
    /* fall through */
  }
  throw new ReviewerError(`${repo} is not a git repository`);
}

async function hasHead(repo: string): Promise<boolean> {
  try {
    await run(repo, ['rev-parse', '--verify', '-q', 'HEAD']);
    return true;
  } catch {
    return false;
  }
}

async function untrackedDiff(repo: string): Promise<string> {
  const list = await run(repo, ['ls-files', '--others', '--exclude-standard', '-z']);
  const files = list.stdout.split('\0').filter(Boolean);
  let out = '';
  for (const f of files) {
    const r = await run(repo, ['diff', '--no-index', '--no-color', '--', '/dev/null', f], [0, 1]);
    out += r.stdout;
  }
  return out;
}

export async function getRawDiff(repo: string, mode: Mode, base?: string): Promise<string> {
  await assertGitRepo(repo);
  let from: string;
  if (mode === 'branch') {
    if (!base) throw new ReviewerError('A base branch is required in branch mode');
    try {
      await run(repo, ['rev-parse', '--verify', '-q', `${base}^{commit}`]);
    } catch {
      throw new ReviewerError(`Base branch "${base}" does not exist in ${repo}`);
    }
    try {
      from = (await run(repo, ['merge-base', base, 'HEAD'])).stdout.trim();
    } catch {
      throw new ReviewerError(`No common ancestor between "${base}" and HEAD`);
    }
  } else {
    from = (await hasHead(repo)) ? 'HEAD' : EMPTY_TREE;
  }
  const tracked = await run(repo, ['diff', '-M', '--no-color', '--no-ext-diff', from]);
  return tracked.stdout + (await untrackedDiff(repo));
}

export async function currentBranch(repo: string): Promise<string> {
  try {
    return (await run(repo, ['symbolic-ref', '--short', 'HEAD'])).stdout.trim() || 'HEAD';
  } catch {
    return 'HEAD'; // detached HEAD
  }
}

export async function listBranches(
  repo: string,
): Promise<{ local: string[]; remote: string[]; defaultBase: string | null }> {
  await assertGitRepo(repo);
  const refs = async (prefix: string) =>
    (await run(repo, ['for-each-ref', '--format=%(refname:strip=2)', prefix])).stdout
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && !s.endsWith('/HEAD'));
  const local = await refs('refs/heads');
  const remote = await refs('refs/remotes');
  const all = [...local, ...remote];
  const pick = (n: string) => all.find((b) => b === n) ?? all.find((b) => b.endsWith(`/${n}`));
  const defaultBase = pick('develop') ?? pick('main') ?? pick('master') ?? null;
  return { local, remote, defaultBase };
}

/** Files larger than this are not sent to the page to expand their hidden lines. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** The lines of a file in the working tree (the new side of every review), by its path from the repository's
 *  top folder as the diff names it. Refuses anything that resolves outside the working tree or inside .git. */
export async function readWorkingFile(repo: string, path: string): Promise<string[]> {
  await assertGitRepo(repo);
  const top = await realpath((await run(repo, ['rev-parse', '--show-toplevel'])).stdout.trim());
  let file: string;
  try {
    file = await realpath(resolve(top, path));
  } catch {
    throw new ReviewerError(`${path} is not in the working tree`);
  }
  const inside = relative(top, file);
  if (!inside || inside.startsWith('..') || isAbsolute(inside) || inside.split(sep)[0] === '.git')
    throw new ReviewerError(`${path} is not in the working tree`);
  const info = await stat(file);
  if (!info.isFile()) throw new ReviewerError(`${path} is not a file`);
  if (info.size > MAX_FILE_BYTES) throw new ReviewerError(`${path} is too large to show`);
  const lines = (await readFile(file, 'utf8')).split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

export const reviewGit: ReviewGit = {
  readDiff: async (repo, query) => parseDiff(await getRawDiff(repo, query.mode, query.base)),
  readFile: readWorkingFile,
  currentBranch,
  listBranches,
};
