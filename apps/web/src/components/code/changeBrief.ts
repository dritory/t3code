import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import type {
  ChangeBrief,
  ChangeBriefAttention,
  ChangeBriefNote,
  ChangeBriefNoteKind,
} from "@t3tools/shared/changeBrief";
import { changeBriefFromToolItem } from "@t3tools/shared/toolOutput";

/** The newest brief the thread's agent handed in; an older one is out of date once replaced. */
export function latestChangeBrief(items: ThreadStructure["turnItems"]): ChangeBrief | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item === undefined || item.type !== "dynamic_tool" || item.status !== "completed") continue;
    const brief = changeBriefFromToolItem(item);
    if (brief !== undefined) return brief;
  }
  return null;
}

const normalized = (path: string) => path.replace(/^\.\//, "").replace(/\\/g, "/");

/**
 * Whether a path the agent wrote names one of `candidates`. Agents write paths from the
 * repository root, from the thread's folder or in full, so a shared tail of whole segments counts.
 */
function briefPathMatches(briefPath: string, candidates: ReadonlyArray<string | null>): boolean {
  const path = normalized(briefPath);
  return candidates.some((candidate) => {
    if (candidate === null || candidate === "") return false;
    const other = normalized(candidate);
    return path === other || path.endsWith(`/${other}`) || other.endsWith(`/${path}`);
  });
}

export function briefAttention(
  brief: ChangeBrief | null,
  candidates: ReadonlyArray<string | null>,
): ChangeBriefAttention | undefined {
  return brief?.files.find((file) => briefPathMatches(file.path, candidates))?.attention;
}

export function briefNotesFor(
  brief: ChangeBrief | null,
  candidates: ReadonlyArray<string | null>,
): ReadonlyArray<ChangeBriefNote> {
  if (brief === null) return [];
  return brief.notes.filter(
    (note) => note.path !== undefined && briefPathMatches(note.path, candidates),
  );
}

/** What needs the reader soonest comes first: what was left to them, then the agent's doubts. */
export const BRIEF_KIND_ORDER: ReadonlyArray<ChangeBriefNoteKind> = [
  "yours",
  "unsure",
  "assumption",
  "decision",
  "claim",
];

/** Kinds that ask something of the reader; a decision or a claim only explains the change. */
export function briefNoteNeedsReader(kind: ChangeBriefNoteKind): boolean {
  return kind === "yours" || kind === "unsure" || kind === "assumption";
}

export const BRIEF_KIND_CLASS: Record<ChangeBriefNoteKind, string> = {
  yours: "text-primary",
  unsure: "text-destructive",
  assumption: "text-warning-foreground",
  decision: "text-info-foreground",
  claim: "text-diff-addition-foreground",
};
