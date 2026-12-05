import { useEffect, useRef } from 'preact/hooks';
import type { FileDiff } from '../../../domain/types';
import { currentFileSection, fileIndex, jumpToComment, jumpToFile } from './navigation';

export type CommandGroup = 'Navigate' | 'Review' | 'View';

export type Command = {
  id: string;
  title: string;
  group: CommandGroup;
  /** The key that runs it, as KeyboardEvent.key reports it. */
  key?: string;
  run: () => void;
  /** False when it cannot run right now (nothing to copy, no diff yet…). */
  enabled: boolean;
};

export type CommandDeps = {
  files: FileDiff[];
  viewed: Record<string, string>;
  setViewed: (file: FileDiff, viewed: boolean) => void;
  canComment: boolean;
  openGeneralComment: () => void;
  /** Null when copying is not available (agent reviews). */
  openPrompt: (() => void) | null;
  openCount: number;
  openSettings: () => void;
  openShortcuts: () => void;
  toggleLayout: () => void;
  refresh: () => void;
};

/** The file the reviewer is reading, if the diff is on screen. */
function currentFile(files: FileDiff[]): FileDiff | undefined {
  const section = currentFileSection();
  return section ? files[fileIndex(section)] : undefined;
}

export function buildCommands(d: CommandDeps): Command[] {
  const hasFiles = d.files.length > 0;
  return [
    { id: 'next-file', title: 'Next file', group: 'Navigate', key: 'j', enabled: hasFiles, run: () => jumpToFile(1) },
    { id: 'prev-file', title: 'Previous file', group: 'Navigate', key: 'k', enabled: hasFiles, run: () => jumpToFile(-1) },
    { id: 'next-comment', title: 'Next comment', group: 'Navigate', key: 'n', enabled: true, run: () => jumpToComment(1) },
    { id: 'prev-comment', title: 'Previous comment', group: 'Navigate', key: 'p', enabled: true, run: () => jumpToComment(-1) },
    {
      id: 'filter-files', title: 'Filter files', group: 'Navigate', key: '/', enabled: true,
      run: () => document.querySelector<HTMLInputElement>('.file-filter input')?.focus(),
    },
    {
      id: 'toggle-viewed', title: 'Mark the current file as viewed / not viewed', group: 'Review', key: 'v', enabled: hasFiles,
      run: () => {
        const file = currentFile(d.files);
        if (file) d.setViewed(file, d.viewed[file.path] !== file.hash);
      },
    },
    {
      id: 'toggle-diff', title: 'Show / hide the current file\'s diff', group: 'Review', key: 'o', enabled: hasFiles,
      run: () => currentFileSection()?.querySelector<HTMLButtonElement>('.toggle-diff')?.click(),
    },
    { id: 'general-comment', title: 'Write a general comment', group: 'Review', key: 'c', enabled: d.canComment, run: d.openGeneralComment },
    {
      id: 'copy-prompt', title: `Preview and copy the prompt (${d.openCount})`, group: 'Review', key: 'y',
      enabled: !!d.openPrompt && d.openCount > 0, run: () => d.openPrompt?.(),
    },
    { id: 'refresh', title: 'Refresh the diff', group: 'Review', key: 'r', enabled: true, run: d.refresh },
    { id: 'toggle-layout', title: 'Switch between unified and split', group: 'View', key: 'l', enabled: true, run: d.toggleLayout },
    { id: 'settings', title: 'Open settings', group: 'View', key: ',', enabled: true, run: d.openSettings },
    { id: 'shortcuts', title: 'Show keyboard shortcuts', group: 'View', key: '?', enabled: true, run: d.openShortcuts },
  ];
}

/** Typing in a field, or a dialog being open, keeps the keys for themselves. */
function ignored(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return true;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return true;
  return !!document.querySelector('.modal-backdrop');
}

/** Run a command when its key is pressed anywhere on the page. */
export function useShortcuts(commands: Command[]): void {
  const latestRef = useRef(commands);
  useEffect(() => {
    latestRef.current = commands;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignored(e)) return;
      const command = latestRef.current.find((c) => c.key === e.key);
      if (!command?.enabled) return;
      e.preventDefault();
      command.run();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
