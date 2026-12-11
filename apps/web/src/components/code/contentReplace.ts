import type { ProjectContentMatch } from "@t3tools/contracts";

/**
 * Replaces the matched ranges of one file's search results in its contents. A result whose line
 * no longer reads as the search saw it is left alone, so a file that changed since is not mangled.
 */
export function replaceMatches(
  contents: string,
  matches: ReadonlyArray<ProjectContentMatch>,
  replacement: string,
): { readonly contents: string; readonly replaced: number; readonly skipped: number } {
  const lines = contents.split("\n");
  let replaced = 0;
  let skipped = 0;
  for (const match of matches) {
    const index = match.lineNumber - 1;
    const line = lines[index];
    // The search cuts a long line short, so its text is a prefix of the line on disk.
    if (line === undefined || !line.startsWith(match.lineContent)) {
      skipped += match.matchRanges.length;
      continue;
    }
    let next = line;
    for (const range of match.matchRanges.toSorted((a, b) => b.start - a.start)) {
      next = next.slice(0, range.start) + replacement + next.slice(range.end);
      replaced += 1;
    }
    lines[index] = next;
  }
  return { contents: lines.join("\n"), replaced, skipped };
}
