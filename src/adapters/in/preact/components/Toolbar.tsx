import { useState } from 'preact/hooks';
import type { Branches, Query, RepoInfo } from '../../../../application/review-model';

export function Toolbar(props: {
  repos: RepoInfo[];
  repoId: string | null;
  query: Query;
  branches: Branches | null;
  onRepo: (id: string) => void;
  onQuery: (q: Query) => void;
  onAddRepo: (path: string) => Promise<void>;
  onRefresh: () => void;
}) {
  const { repos, repoId, query, branches } = props;
  const [path, setPath] = useState('');
  const bases = branches ? [...branches.local, ...branches.remote] : [];
  return (
    <div class="toolbar">
      <label>
        Repo{' '}
        <select value={repoId ?? ''} onChange={(e) => props.onRepo((e.target as HTMLSelectElement).value)}>
          {repos.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </label>
      <form
        class="add-repo"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!path.trim()) return;
          await props.onAddRepo(path.trim());
          setPath('');
        }}
      >
        <input placeholder="Add repo by path…" value={path} onInput={(e) => setPath((e.target as HTMLInputElement).value)} />
        <button type="submit" disabled={!path.trim()}>Add</button>
      </form>
      <span class="spacer" />
      <div class="seg" role="group" aria-label="Compare">
        <button class={query.mode === 'uncommitted' ? 'on' : ''} onClick={() => props.onQuery({ mode: 'uncommitted' })}>
          Uncommitted vs HEAD
        </button>
        <button
          class={query.mode === 'branch' ? 'on' : ''}
          onClick={() => props.onQuery({ mode: 'branch', base: query.base ?? branches?.defaultBase ?? undefined })}
        >
          Branch vs base
        </button>
      </div>
      {query.mode === 'branch' && (
        <label>
          Base{' '}
          <select value={query.base ?? ''} onChange={(e) => props.onQuery({ mode: 'branch', base: (e.target as HTMLSelectElement).value })}>
            {bases.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
      )}
      <button onClick={props.onRefresh}>Refresh</button>
    </div>
  );
}
