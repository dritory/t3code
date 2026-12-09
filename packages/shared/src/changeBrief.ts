import * as Predicate from "effect/Predicate";

export const CHANGE_BRIEF_TOOL_NAME = "change_brief";

export const CHANGE_BRIEF_NOTE_KINDS = [
  "claim",
  "decision",
  "assumption",
  "unsure",
  "yours",
] as const;
export type ChangeBriefNoteKind = (typeof CHANGE_BRIEF_NOTE_KINDS)[number];

export const CHANGE_BRIEF_ATTENTIONS = ["read", "skim", "skip"] as const;
export type ChangeBriefAttention = (typeof CHANGE_BRIEF_ATTENTIONS)[number];

export const CHANGE_BRIEF_LIMITS = {
  summary: 600,
  notes: 40,
  text: 400,
  evidence: 200,
  path: 260,
  files: 100,
} as const;
// The limits above, with every field full and JSON overhead, stay under this many bytes.
export const CHANGE_BRIEF_MAX_BYTES = 96 * 1024;

export interface ChangeBriefNote {
  readonly kind: ChangeBriefNoteKind;
  readonly text: string;
  readonly path?: string;
  readonly line?: number;
  readonly evidence?: string;
}

export interface ChangeBriefFile {
  readonly path: string;
  readonly attention: ChangeBriefAttention;
}

/** The authoring agent's own account of a change: what it does, why, and where to look. */
export interface ChangeBrief {
  readonly summary?: string;
  readonly notes: ReadonlyArray<ChangeBriefNote>;
  readonly files: ReadonlyArray<ChangeBriefFile>;
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() !== "" && value.length <= max ? value : undefined;

const oneOf = <T extends string>(value: unknown, options: ReadonlyArray<T>): T | undefined =>
  options.find((option) => option === value);

/** Reads a brief from untrusted tool output. All or nothing, so a half-read brief never shows. */
export function readChangeBrief(value: unknown): ChangeBrief | undefined {
  if (!Predicate.isObject(value)) return undefined;
  const rawNotes = value.notes ?? [];
  const rawFiles = value.files ?? [];
  if (!Array.isArray(rawNotes) || rawNotes.length > CHANGE_BRIEF_LIMITS.notes) return undefined;
  if (!Array.isArray(rawFiles) || rawFiles.length > CHANGE_BRIEF_LIMITS.files) return undefined;
  const notes: ChangeBriefNote[] = [];
  for (const raw of rawNotes) {
    if (!Predicate.isObject(raw)) return undefined;
    const kind = oneOf(raw.kind, CHANGE_BRIEF_NOTE_KINDS);
    const body = text(raw.text, CHANGE_BRIEF_LIMITS.text);
    if (kind === undefined || body === undefined) return undefined;
    const path = text(raw.path, CHANGE_BRIEF_LIMITS.path);
    const evidence = text(raw.evidence, CHANGE_BRIEF_LIMITS.evidence);
    const line =
      typeof raw.line === "number" && Number.isSafeInteger(raw.line) && raw.line > 0
        ? raw.line
        : undefined;
    notes.push({
      kind,
      text: body,
      ...(path === undefined ? {} : { path }),
      ...(path === undefined || line === undefined ? {} : { line }),
      ...(evidence === undefined ? {} : { evidence }),
    });
  }
  const files: ChangeBriefFile[] = [];
  for (const raw of rawFiles) {
    if (!Predicate.isObject(raw)) return undefined;
    const path = text(raw.path, CHANGE_BRIEF_LIMITS.path);
    const attention = oneOf(raw.attention, CHANGE_BRIEF_ATTENTIONS);
    if (path === undefined || attention === undefined) return undefined;
    files.push({ path, attention });
  }
  const summary = text(value.summary, CHANGE_BRIEF_LIMITS.summary);
  if (summary === undefined && notes.length === 0 && files.length === 0) return undefined;
  return { ...(summary === undefined ? {} : { summary }), notes, files };
}
