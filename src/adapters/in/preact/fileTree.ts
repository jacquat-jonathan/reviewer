import type { FileDiff } from '../../../domain/types';

export type TreeItem = { f: FileDiff; i: number; isViewed: boolean };

export type FolderNode = {
  kind: 'folder';
  path: string;
  name: string;
  children: TreeNode[];
  fileCount: number;
  viewedCount: number;
  commentCount: number;
};

export type FileNode = {
  kind: 'file';
  item: TreeItem;
  name: string;
  commentCount: number;
};

export type TreeNode = FolderNode | FileNode;

type MutableFolder = {
  path: string;
  name: string;
  folders: Map<string, MutableFolder>;
  files: FileNode[];
};

function compactAndFinalize(folder: MutableFolder): FolderNode {
  let current = folder;
  let name = folder.name;
  while (current.files.length === 0 && current.folders.size === 1) {
    const [only] = current.folders.values();
    name = `${name}/${only.name}`;
    current = only;
  }
  const childFolders = [...current.folders.values()].map(compactAndFinalize);
  const children: TreeNode[] = [...childFolders, ...current.files];
  let fileCount = current.files.length;
  let viewedCount = current.files.filter((n) => n.item.isViewed).length;
  let commentCount = current.files.reduce((sum, n) => sum + n.commentCount, 0);
  for (const sub of childFolders) {
    fileCount += sub.fileCount;
    viewedCount += sub.viewedCount;
    commentCount += sub.commentCount;
  }
  return { kind: 'folder', path: current.path, name, children, fileCount, viewedCount, commentCount };
}

/** Build a nested, single-child-compacted folder tree from diff items. */
export function buildFileTree(items: TreeItem[], commentCounts: Record<string, number> = {}): TreeNode[] {
  const root: MutableFolder = { path: '', name: '', folders: new Map(), files: [] };
  for (const item of items) {
    const parts = item.f.path.split('/');
    const fileName = parts.pop()!;
    let cursor = root;
    let prefix = '';
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      let next = cursor.folders.get(part);
      if (!next) {
        next = { path: prefix, name: part, folders: new Map(), files: [] };
        cursor.folders.set(part, next);
      }
      cursor = next;
    }
    cursor.files.push({ kind: 'file', item, name: fileName, commentCount: commentCounts[item.f.path] ?? 0 });
  }
  return [...[...root.folders.values()].map(compactAndFinalize), ...root.files];
}

/** Collect every folder path in a subtree (including the node itself if it is a folder). */
export function collectFolderPaths(nodes: TreeNode[]): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.kind === 'folder') {
      paths.push(node.path, ...collectFolderPaths(node.children));
    }
  }
  return paths;
}
