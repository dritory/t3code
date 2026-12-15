import type {
  ThreadStructureTurnItem,
  ThreadStructureVisibleTurnItem,
} from "@t3tools/client-runtime/state/shell";

import { resolveDiffPathForWorkspace } from "~/diffFileActions";

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;
// Shorter lines (`}`, `});`, `end`) match some edit by accident.
const MIN_SIGNIFICANT_CHARACTERS = 4;

function significantLine(line: string): string | null {
  const text = line.trim();
  return text.replaceAll(/\s/g, "").length < MIN_SIGNIFICANT_CHARACTERS ? null : text;
}

function headerPath(row: string): string | null {
  let name = row.slice(4).trim();
  if (name.startsWith('"')) {
    try {
      name = JSON.parse(name) as string;
    } catch {
      return null;
    }
  }
  return name === "/dev/null" ? null : name.replace(/^b\//, "");
}

const samePath = (a: string, b: string) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);

/**
 * Whether a tool call's patch adds, to file `path`, a line whose text (ignoring indentation) is
 * one of `selectedLines`. Line numbers are not compared: later edits move them.
 */
export function patchWritesAnyLine(
  patch: string,
  path: string,
  selectedLines: ReadonlyArray<string>,
): boolean {
  const wanted = new Set(selectedLines.flatMap((line) => significantLine(line) ?? []));
  if (wanted.size === 0) return false;
  const rows = patch.split("\n");
  // A patch that names no file is the file's own.
  let inFile = !rows.some((row) => row.startsWith("+++ "));
  let inHunk = false;
  for (const [index, row] of rows.entries()) {
    if (row.startsWith("diff --git ") || row.startsWith("Index: ")) {
      inHunk = false;
      continue;
    }
    if (row.startsWith("+++ ") && (!inHunk || rows[index - 1]?.startsWith("--- "))) {
      inHunk = false;
      const name = headerPath(row);
      inFile = name !== null && samePath(name, path);
      continue;
    }
    if (HUNK_HEADER.test(row)) {
      inHunk = true;
      continue;
    }
    if (!inHunk || !inFile || !row.startsWith("+")) continue;
    const text = significantLine(row.slice(1));
    if (text !== null && wanted.has(text)) return true;
  }
  return false;
}

export type FileEdit = ThreadStructureVisibleTurnItem & {
  readonly item: Extract<ThreadStructureTurnItem, { readonly type: "file_change" }>;
};

/** This thread's finished edits to `relativePath`, newest first. */
export function threadEditsToFile(
  items: ReadonlyArray<ThreadStructureVisibleTurnItem>,
  threadId: string,
  relativePath: string,
  workspaceRoot: string,
): ReadonlyArray<FileEdit> {
  return items
    .filter((row): row is FileEdit => {
      const { sourceThreadId, item } = row;
      if (sourceThreadId !== threadId || item.type !== "file_change") return false;
      if (item.status !== "completed") return false;
      const paths = item.changes?.map((change) => change.path) ?? [item.fileName];
      return paths.some(
        (filePath) =>
          resolveDiffPathForWorkspace({ filePath, workspaceRoot, repositoryRoot: undefined }) ===
          relativePath,
      );
    })
    .reverse();
}
