import { useState } from 'preact/hooks';
import type { Branches, Query, RepoInfo } from '../../../../application/review-model';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** The value of the repository menu's last choice, which adds a repository instead of switching. */
const ADD = '';

function AddRepoDialog(props: { onAdd: (path: string) => Promise<boolean>; onClose: () => void }) {
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    if (await props.onAdd(path.trim())) return props.onClose();
    setBusy(false); // the error is shown on the page; keep the path so it can be fixed
  };
  return (
    <Modal
      title="Add repository"
      onClose={props.onClose}
      footer={
        <>
          <span class="spacer" />
          <button onClick={props.onClose}>Cancel</button>
          <button class="primary" type="submit" form="add-repo" disabled={busy || !path.trim()}>Add</button>
        </>
      }
    >
      <form id="add-repo" class="add-repo" onSubmit={(e) => { e.preventDefault(); if (path.trim()) void add(); }}>
        <input
          aria-label="Repository path"
          placeholder="Add repo by path…"
          value={path}
          data-autofocus
          onInput={(e) => setPath((e.target as HTMLInputElement).value)}
        />
      </form>
    </Modal>
  );
}

/** The repository, branch and comparison controls of the top bar. */
export function Toolbar(props: {
  repos: RepoInfo[];
  repoId: string | null;
  branch?: string;
  query: Query;
  branches: Branches | null;
  onRepo: (id: string) => void;
  onQuery: (q: Query) => void;
  onAddRepo: (path: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const { repos, repoId, query, branches } = props;
  const [adding, setAdding] = useState(false);
  const bases = branches ? [...branches.local, ...branches.remote] : [];
  return (
    <>
      <span class="repo-picker">
        <select
          aria-label="Repo"
          value={repoId ?? ADD}
          onChange={(e) => {
            const select = e.target as HTMLSelectElement;
            if (select.value !== ADD) return props.onRepo(select.value);
            select.value = repoId ?? ADD;
            setAdding(true);
          }}
        >
          {repos.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
          <option value={ADD}>Add repository…</option>
        </select>
        {props.branch && <span class="branch" title="Current branch">{props.branch}</span>}
      </span>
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
        <select aria-label="Base" value={query.base ?? ''} onChange={(e) => props.onQuery({ mode: 'branch', base: (e.target as HTMLSelectElement).value })}>
          {bases.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      )}
      <button class="icon-button" aria-label="Refresh" title="Refresh the diff (r)" onClick={props.onRefresh}>
        <Icon name="refresh" />
      </button>
      {adding && <AddRepoDialog onAdd={props.onAddRepo} onClose={() => setAdding(false)} />}
    </>
  );
}
