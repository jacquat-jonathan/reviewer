import { useEffect } from 'preact/hooks';
import type { Query, StackLayer } from '../../../../application/review-model';

export function StackBar(props: {
  layers: StackLayer[];
  defaultBase: string | null;
  query: Query;
  onQuery: (q: Query) => void;
}) {
  const { layers, defaultBase, query, onQuery } = props;
  const activeIdx = query.mode === 'branch' && query.head
    ? layers.findIndex((l) => l.name === query.head && l.base === query.base)
    : -1;
  const isFullStack = query.mode === 'branch' && !query.head && query.base === defaultBase;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const start = activeIdx >= 0 ? activeIdx : layers.findIndex((l) => l.current);
      const nextIdx = Math.max(0, Math.min(layers.length - 1, (start >= 0 ? start : 0) + delta));
      const layer = layers[nextIdx];
      if (layer) onQuery({ mode: 'branch', base: layer.base, head: layer.name });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [layers, activeIdx, onQuery]);

  return (
    <div class="stack-bar" role="navigation" aria-label="PR stack">
      <span class="stack-label">Stack</span>
      {defaultBase && <span class="stack-trunk">{defaultBase}</span>}
      {layers.map((layer, i) => {
        const active = i === activeIdx;
        return (
          <button
            key={layer.name}
            type="button"
            class={`stack-step${active ? ' on' : ''}${layer.current ? ' current' : ''}`}
            aria-current={active ? 'step' : undefined}
            title={`Review ${layer.base}..${layer.name} (${layer.commits} commit${layer.commits === 1 ? '' : 's'})`}
            onClick={() => onQuery({ mode: 'branch', base: layer.base, head: layer.name })}
          >
            <span class="stack-index">{i + 1}/{layers.length}</span>
            <span class="stack-name">{layer.name}</span>
            <span class="stack-commits">{layer.commits}c</span>
          </button>
        );
      })}
      {defaultBase && (
        <button
          type="button"
          class={`stack-step stack-full${isFullStack ? ' on' : ''}`}
          onClick={() => onQuery({ mode: 'branch', base: defaultBase })}
        >
          Full stack
        </button>
      )}
    </div>
  );
}
