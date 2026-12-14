import { useMemo, useState } from 'preact/hooks';
import type { Branches, Query, RepoInfo } from '../../../../application/review-model';
import { Dropdown, type DropdownGroup } from './Dropdown';
import { Icon } from './Icon';
import { Modal } from './Modal';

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
  recentBases?: string[];
  baseTriggerRef?: { current: HTMLButtonElement | null };
  onRepo: (id: string) => void;
  onQuery: (q: Query) => void;
  onAddRepo: (path: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const { repos, repoId, query, branches, recentBases = [] } = props;
  const [adding, setAdding] = useState(false);

  const repoGroups: DropdownGroup[] = useMemo(
    () => [{ options: repos.map((r) => ({ value: r.id, label: r.name, hint: r.path })) }],
    [repos],
  );

  const baseGroups: DropdownGroup[] = useMemo(() => {
    if (!branches) return [];
    const all = new Set([...branches.local, ...branches.remote]);
    const recent = recentBases.filter((b) => all.has(b));
    const badge = (b: string) => (b === branches.defaultBase ? 'default' : undefined);
    const groups: DropdownGroup[] = [];
    if (recent.length > 0) {
      groups.push({ label: 'Recent', options: recent.map((b) => ({ value: b, label: b, badge: badge(b) })) });
    }
    // A recent base is listed once, under Recent, so the menu never marks two rows as the selected one.
    const rest = (list: string[]) => list.filter((b) => !recent.includes(b));
    const local = rest(branches.local);
    const remote = rest(branches.remote);
    if (local.length > 0) groups.push({ label: 'Local', options: local.map((b) => ({ value: b, label: b, badge: badge(b) })) });
    if (remote.length > 0) groups.push({ label: 'Remote', options: remote.map((b) => ({ value: b, label: b, badge: badge(b) })) });
    return groups;
  }, [branches, recentBases]);

  return (
    <>
      <span class="repo-picker">
        <Dropdown
          label="Repo"
          value={repoId ?? ''}
          placeholder="Add repository…"
          groups={repoGroups}
          searchable={repos.length > 5}
          searchPlaceholder="Filter repositories…"
          onChange={props.onRepo}
          footerAction={{ label: '+ Add repository…', onClick: () => setAdding(true) }}
        />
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
        <Dropdown
          label="Base"
          value={query.base ?? ''}
          placeholder="Pick base…"
          groups={baseGroups}
          searchable
          searchPlaceholder="Filter branches…"
          triggerRef={props.baseTriggerRef}
          onChange={(base) => props.onQuery({ mode: 'branch', base })}
        />
      )}
      <button class="icon-button" aria-label="Refresh" title="Refresh the diff (r)" onClick={props.onRefresh}>
        <Icon name="refresh" />
      </button>
      {adding && <AddRepoDialog onAdd={props.onAddRepo} onClose={() => setAdding(false)} />}
    </>
  );
}
