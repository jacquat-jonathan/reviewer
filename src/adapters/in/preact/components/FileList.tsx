import type { Comment, FileDiff } from '../../../../domain/types';

function countFor(path: string, comments: Comment[]): number {
  return comments.filter((c) => (c.scope === 'file' ? c.path === path : c.scope === 'line' && c.anchor?.path === path)).length;
}

export function FileList(props: {
  files: FileDiff[];
  comments: Comment[];
  viewed: Record<string, string>;
  onViewed: (file: FileDiff, viewed: boolean) => void;
}) {
  const { files, comments, viewed } = props;
  const done = files.filter((f) => viewed[f.path] === f.hash).length;
  return (
    <nav class="sidebar">
      <h3>{files.length} changed file{files.length === 1 ? '' : 's'} · viewed {done}/{files.length}</h3>
      {files.map((f, i) => {
        const cut = f.path.lastIndexOf('/');
        const n = countFor(f.path, comments);
        const isViewed = viewed[f.path] === f.hash;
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
