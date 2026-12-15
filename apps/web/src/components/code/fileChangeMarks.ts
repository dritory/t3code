export interface FileChangeMarks {
  /** One-based lines of the file that the branch added. */
  readonly added: ReadonlyArray<number>;
  /** Lines that replaced older ones. */
  readonly modified: ReadonlyArray<number>;
  /** Runs of removed lines, each placed after the line of the new file it followed (0 for the top). */
  readonly removed: ReadonlyArray<RemovedLines>;
}

export interface RemovedLines {
  readonly afterLine: number;
  readonly lines: ReadonlyArray<string>;
}

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Reads which lines of the new file a one-file unified patch touched. Within a run of changed
 * lines, additions pair off with the removals before them as modifications, as editors show it.
 */
export function fileChangeMarks(patch: string): FileChangeMarks {
  const added: number[] = [];
  const modified: number[] = [];
  const removed: RemovedLines[] = [];
  let line = 0;
  let unpaired = 0;
  let run: string[] = [];
  let runStart = 0;
  let inHunk = false;
  const closeRun = () => {
    if (run.length > 0) removed.push({ afterLine: runStart - 1, lines: run });
    run = [];
    unpaired = 0;
  };
  for (const row of patch.split("\n")) {
    const header = HUNK_HEADER.exec(row);
    if (header) {
      closeRun();
      line = Number(header[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || row.startsWith("\\")) continue;
    if (row.startsWith("-")) {
      if (run.length === 0) runStart = line;
      run.push(row.slice(1));
      unpaired += 1;
    } else if (row.startsWith("+")) {
      if (unpaired > 0) {
        modified.push(line);
        unpaired -= 1;
      } else {
        added.push(line);
      }
      line += 1;
    } else {
      closeRun();
      line += 1;
    }
  }
  closeRun();
  return { added, modified, removed };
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
  const removed = marks.removed.map((run) => run.afterLine + 1);
  if (removed.length > 0) {
    rules.push(
      `${selectors(removed)}{background-image:linear-gradient(to bottom left, var(--diff-deletion-foreground, #f85149) 50%, transparent 50%) !important;background-size:5px 5px !important;background-position:top right !important;background-repeat:no-repeat !important}`,
    );
  }
  return rules.join("\n");
}

/** A dot at the start of the line-number cell, where the agent left a note that is not shown. */
export function noteMarksCss(lines: ReadonlyArray<number>): string {
  if (lines.length === 0) return "";
  return `${selectors(lines)}{background-image:radial-gradient(circle, var(--info, #58a6ff) 2px, transparent 2.5px) !important;background-size:6px 6px !important;background-position:left 3px center !important;background-repeat:no-repeat !important;cursor:pointer}`;
}

export interface ChangeTick {
  readonly kind: "added" | "modified" | "removed" | "note";
  /** First line of the run, unique among ticks of one kind. */
  readonly line: number;
  /** Where the run starts and how tall it is, as fractions of the whole file. */
  readonly top: number;
  readonly height: number;
}

/**
 * Ticks for a strip beside the scrollbar, one per run of changed lines. Lines of one kind closer
 * than a quarter of a percent of the file apart merge, so a rewritten file stays a few ticks.
 */
export function changeTicks(
  marks: FileChangeMarks,
  noteLines: ReadonlyArray<number>,
  lineCount: number,
): ChangeTick[] {
  const total = Math.max(lineCount, 1);
  const gap = Math.ceil(total / 400);
  const runs = (kind: ChangeTick["kind"], lines: ReadonlyArray<number>, span: number) => {
    const ticks: ChangeTick[] = [];
    let start = 0;
    let end = 0;
    const close = () => {
      const top = Math.min(start - 1, total) / total;
      ticks.push({
        kind,
        line: start,
        top,
        height: Math.min((end - start + span) / total, 1 - top),
      });
    };
    for (const line of [...new Set(lines)].toSorted((a, b) => a - b)) {
      if (start !== 0 && line - end <= gap) {
        end = line;
        continue;
      }
      if (start !== 0) close();
      start = line;
      end = line;
    }
    if (start !== 0) close();
    return ticks;
  };
  return [
    ...runs("added", marks.added, 1),
    ...runs("modified", marks.modified, 1),
    // A removal sits between two lines, so its tick has no height of its own.
    ...runs(
      "removed",
      marks.removed.map((run) => run.afterLine + 1),
      0,
    ),
    ...runs("note", noteLines, 1),
  ];
}
