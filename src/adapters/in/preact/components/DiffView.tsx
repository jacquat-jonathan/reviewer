import type { FileDiff } from '../../../../domain/types';
import { SplitFile } from './SplitFile';
import { UnifiedFile } from './UnifiedFile';

export type Layout = 'unified' | 'split';

export function DiffView({ files, layout }: { files: FileDiff[]; layout: Layout }) {
  if (files.length === 0) return <div class="empty">No changes to review.</div>;
  const File = layout === 'split' ? SplitFile : UnifiedFile;
  return (
    <>
      {files.map((f, i) => (
        <File key={f.path} file={f} index={i} />
      ))}
    </>
  );
}
