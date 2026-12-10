import { useEffect, useState } from 'preact/hooks';
import type { Comment, FileDiff } from '../../../../domain/types';
import { currentFileSection, fileIndex } from '../navigation';
import { Icon } from './Icon';

function countFor(path: string, comments: Comment[]): number {
  return comments.filter((c) => (c.scope === 'file' ? c.path === path : c.scope === 'line' && c.anchor?.path === path)).length;
}

/** Every space-separated word of the filter appears in the path, ignoring case. */
export function matchesFilter(path: string, filter: string): boolean {
  const lower = path.toLowerCase();
  return filter.toLowerCase().split(/\s+/).every((word) => lower.includes(word));
}

const STATUS: Record<FileDiff['status'], string> = { added: 'A', deleted: 'D', modified: 'M', renamed: 'R', binary: 'B' };

function statusTitle(f: FileDiff): string {
  if (f.status === 'renamed') return `Renamed from ${f.oldPath}`;
  return f.status[0].toUpperCase() + f.status.slice(1);
}

type Item = { f: FileDiff; i: number };

/** Files by folder, the folders in the order their first file appears. Files at the root have the folder ''. */
export function groupByFolder<T extends Item>(items: T[]): { folder: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const folder = item.f.path.slice(0, Math.max(0, item.f.path.lastIndexOf('/')));
    groups.set(folder, [...(groups.get(folder) ?? []), item]);
  }
  return [...groups].map(([folder, list]) => ({ folder, items: list }));
}

/** The index of the file the reviewer is reading, followed as the page scrolls (once per frame). */
function useCurrentFile(files: FileDiff[]): number | null {
  const [current, setCurrent] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const section = currentFileSection();
      setCurrent(section ? fileIndex(section) : null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [files]);
  return current;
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
  /** A closed review: files can no longer be marked as viewed. */
  locked?: boolean;
}) {
  const { files, comments, viewed, hideViewed = false } = props;
  const [filter, setFilter] = useState('');
  const current = useCurrentFile(files);
  const done = files.filter((f) => viewed[f.path] === f.hash).length;
  // Keep each file's index in the whole list: the links point at the diff's #file-<index>.
  const shown = files
    .map((f, i) => ({ f, i, isViewed: viewed[f.path] === f.hash }))
    .filter(({ f, isViewed }) => !(hideViewed && isViewed) && matchesFilter(f.path, filter.trim()));
  return (
    <nav class="sidebar">
      <h3>{files.length} changed file{files.length === 1 ? '' : 's'}</h3>
      <div class="progress-row">
        <div class="progress" role="progressbar" aria-label="Viewed files" aria-valuemin={0} aria-valuemax={files.length} aria-valuenow={done}>
          <div class="progress-fill" style={{ width: `${files.length ? Math.round((done / files.length) * 100) : 0}%` }} />
        </div>
        <span class="progress-text">{done} of {files.length} viewed</span>
      </div>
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
      {groupByFolder(shown).map(({ folder, items }) => (
        <div key={folder} class="file-folder">
          {folder && <div class="file-group" title={folder}><Icon name="folder" size={14} />{folder}</div>}
          {items.map(({ f, i, isViewed }) => {
            const n = countFor(f.path, comments);
            return (
              <div key={f.path} class={`file-item${isViewed ? ' viewed' : ''}${current === i ? ' current' : ''}`}>
                <input
                  type="checkbox"
                  checked={isViewed}
                  disabled={props.locked}
                  title="Mark as viewed"
                  onChange={(e) => props.onViewed(f, (e.target as HTMLInputElement).checked)}
                />
                <a href={`#file-${i}`} aria-current={current === i ? 'location' : undefined}>
                  <span class={`status status-${f.status}`} title={statusTitle(f)}>{STATUS[f.status]}</span>
                  <span class="name">{f.path.slice(f.path.lastIndexOf('/') + 1)}</span>
                  <span class="counts">
                    <span class="plus">+{f.added}</span> <span class="minus">−{f.removed}</span>
                  </span>
                  {n > 0 && <span class="comment-count" title={`${n} comment${n === 1 ? '' : 's'}`}><Icon name="comment" size={12} />{n}</span>}
                </a>
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
