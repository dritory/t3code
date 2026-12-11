import type { ChangeBrief, ChangeBriefAttention } from "@t3tools/shared/changeBrief";

import { briefNotesFor } from "./changeBrief";
import type { ChangeGroup } from "./changeGroups";

export interface ReviewStop {
  /** Named from the workspace root, as the file panel opens it. */
  readonly path: string;
  readonly line?: number;
}

interface WalkRow {
  readonly file: { readonly path: string };
  readonly workspacePath: string | null;
  readonly deleted: boolean;
  readonly group: ChangeGroup;
  readonly attention: ChangeBriefAttention | undefined;
}

/**
 * The places in a change worth a reader's time, in the order the files are listed: each line the
 * agent left a note on, files it said to read, contracts, and code files it did not mention.
 * Tests, docs, generated files and code it marked as skimmable are passed over and counted.
 */
export function reviewWalk(
  rows: ReadonlyArray<WalkRow>,
  brief: ChangeBrief | null,
): { readonly stops: ReadonlyArray<ReviewStop>; readonly skipped: number } {
  const stops: ReviewStop[] = [];
  let skipped = 0;
  for (const row of rows) {
    const path = row.workspacePath;
    if (path === null || row.deleted || row.group === "mechanical") {
      skipped += 1;
      continue;
    }
    const notes = briefNotesFor(brief, [row.file.path, path]);
    const lines = [...new Set(notes.flatMap((note) => note.line ?? []))].toSorted((a, b) => a - b);
    if (lines.length > 0) {
      for (const line of lines) stops.push({ path, line });
    } else if (
      notes.length > 0 ||
      row.attention === "read" ||
      row.group === "interface" ||
      // A code file the agent said nothing about is not glue on its say-so.
      (row.group === "code" && row.attention === undefined)
    ) {
      stops.push({ path });
    } else {
      skipped += 1;
    }
  }
  return { stops, skipped };
}
