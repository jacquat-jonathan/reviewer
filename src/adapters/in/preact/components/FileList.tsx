import { useState } from 'preact/hooks';
import type { Comment, FileDiff } from '../../../../domain/types';

function countFor(path: string, comments: Comment[]): number {
  return comments.filter((c) => (c.scope === 'file' ? c.path === path : c.scope === 'line' && c.anchor?.path === path)).length;
}

/** Every space-separated word of the filter appears in the path, ignoring case. */
export function matchesFilter(path: string, filter: string): boolean {
  const lower = path.toLowerCase();
  return filter.toLowerCase().split(/\s+/).every((word) => lower.includes(word));
}

export function FileList(props: {
  files: FileDiff[];
  comments: Comment[];
  viewed: Record<string, string>;
  onViewed: (file: FileDiff, viewed: boolean) => void;
  hideViewed?: boolean;
  onHideViewed?: (hide: boolean) => void;
  showResolved?: boolean;
  onShowResolved?: (show: boolean) => void;
}) {
  const { files, comments, viewed, hideViewed = false } = props;
  const [filter, setFilter] = useState('');
  const done = files.filter((f) => viewed[f.path] === f.hash).length;
  // Keep each file's index in the whole list: the links point at the diff's #file-<index>.
  const shown = files
    .map((f, i) => ({ f, i, isViewed: viewed[f.path] === f.hash }))
    .filter(({ f, isViewed }) => !(hideViewed && isViewed) && matchesFilter(f.path, filter.trim()));
  return (
    <nav class="sidebar">
      <h3>{files.length} changed file{files.length === 1 ? '' : 's'} · viewed {done}/{files.length}</h3>
      <div class="file-filter">
        <input
          type="search"
          placeholder="Filter files…"
          aria-label="Filter files"
          value={filter}
          onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setFilter('');
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {props.onHideViewed && (
          <label class="check">
            <input type="checkbox" checked={hideViewed} onChange={(e) => props.onHideViewed!((e.target as HTMLInputElement).checked)} />
            Hide viewed
          </label>
        )}
        {props.onShowResolved && (
          <label class="check">
            <input type="checkbox" checked={!!props.showResolved} onChange={(e) => props.onShowResolved!((e.target as HTMLInputElement).checked)} />
            Show resolved
          </label>
        )}
      </div>
      {shown.length === 0 && files.length > 0 && (
        <div class="file-filter-empty">{filter.trim() ? 'No files match.' : 'All files viewed.'}</div>
      )}
      {shown.map(({ f, i, isViewed }) => {
        const cut = f.path.lastIndexOf('/');
        const n = countFor(f.path, comments);
        return (
          <div key={f.path} class={`file-item${isViewed ? ' viewed' : ''}`}>
            <input
              type="checkbox"
              checked={isViewed}
              title="Mark as viewed"
              onChange={(e) => props.onViewed(f, (e.target as HTMLInputElement).checked)}
            />
            <a href={`#file-${i}`}>
              {cut > 0 && <div class="dir">{f.path.slice(0, cut + 1)}</div>}
              <span class="name">{f.path.slice(cut + 1)}</span>
              <span class="counts">
                <span class="plus">+{f.added}</span> <span class="minus">−{f.removed}</span>
              </span>
              {n > 0 && <span class="badge warn" title={`${n} comment${n === 1 ? '' : 's'}`}>💬 {n}</span>}
            </a>
          </div>
        );
      })}
    </nav>
  );
}
