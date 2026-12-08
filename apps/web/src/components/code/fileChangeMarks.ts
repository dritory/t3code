export interface FileChangeMarks {
  /** One-based lines of the file that the branch added. */
  readonly added: ReadonlyArray<number>;
  /** Lines that replaced older ones. */
  readonly modified: ReadonlyArray<number>;
  /** Lines with removed lines just above them; 0 stands for the end of the file. */
  readonly removedAbove: ReadonlyArray<number>;
}

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Reads which lines of the new file a one-file unified patch touched. Within a run of changed
 * lines, additions pair off with the removals before them as modifications, as editors show it.
 */
export function fileChangeMarks(patch: string): FileChangeMarks {
  const added: number[] = [];
  const modified: number[] = [];
  const removedAbove: number[] = [];
  let line = 0;
  let removed = 0;
  let inHunk = false;
  const closeRun = () => {
    if (removed > 0) removedAbove.push(line);
    removed = 0;
  };
  for (const row of patch.split("\n")) {
    const header = HUNK_HEADER.exec(row);
    if (header) {
      if (inHunk) closeRun();
      line = Number(header[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || row.startsWith("\\")) continue;
    if (row.startsWith("-")) {
      removed += 1;
    } else if (row.startsWith("+")) {
      if (removed > 0) {
        modified.push(line);
        removed -= 1;
      } else {
        added.push(line);
      }
      line += 1;
    } else {
      closeRun();
      line += 1;
    }
  }
  if (inHunk && removed > 0) removedAbove.push(0);
  return { added, modified, removedAbove };
}

const selectors = (lines: ReadonlyArray<number>) =>
  lines.map((line) => `[data-column-number="${line}"]`).join(",");

/** Styles the viewer's line-number cells: a bar beside added and modified lines, a wedge where lines went. */
export function fileChangeMarksCss(marks: FileChangeMarks): string {
  const rules: string[] = [];
  if (marks.added.length > 0) {
    rules.push(
      `${selectors(marks.added)}{box-shadow:inset -2px 0 0 var(--diff-addition-foreground, #3fb950) !important}`,
    );
  }
  if (marks.modified.length > 0) {
    rules.push(
      `${selectors(marks.modified)}{box-shadow:inset -2px 0 0 var(--info, #58a6ff) !important}`,
    );
  }
  const removed = marks.removedAbove.filter((line) => line > 0);
  if (removed.length > 0) {
    rules.push(
      `${selectors(removed)}{background-image:linear-gradient(to bottom left, var(--diff-deletion-foreground, #f85149) 50%, transparent 50%) !important;background-size:5px 5px !important;background-position:top right !important;background-repeat:no-repeat !important}`,
    );
  }
  return rules.join("\n");
}
