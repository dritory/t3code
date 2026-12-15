import type {
  ChangeBrief,
  ChangeBriefNote,
  ChangeBriefNoteKind,
} from "@t3tools/shared/changeBrief";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Schema } from "effect";
import { useState } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";

import { BRIEF_KIND_CLASS, BRIEF_KIND_ORDER } from "./changeBrief";

const BRIEF_FOLD_STORAGE_KEY = "t3code:change-brief-folded";

export function useBriefKindLabels(): Record<ChangeBriefNoteKind, string> {
  const gt = useGT();
  return {
    yours: gt({ context: "label of a note: a part the agent left for the user" })`Left for you`,
    unsure: gt({ context: "label of a note: code the agent doubts" })`Unsure`,
    assumption: gt({ context: "label of a note" })`Assumption`,
    decision: gt({ context: "label of a note" })`Decision`,
    claim: gt({ context: "label of a note: something the change is said to do" })`Does`,
  };
}

/** One note from the agent's brief, as it reads both in the files column and inside a file. */
export function ChangeBriefNoteBody({
  note,
  label,
  clamp = false,
}: {
  note: ChangeBriefNote;
  label: string;
  clamp?: boolean;
}) {
  const gt = useGT();
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className={cn("text-2xs font-medium", BRIEF_KIND_CLASS[note.kind])}>{label}</span>
      <span className={cn("text-xs leading-snug text-foreground", clamp && "line-clamp-4")}>
        {note.text}
      </span>
      {note.evidence ? (
        <span className={cn("text-2xs text-muted-foreground", clamp && "line-clamp-2")}>
          {gt`Checked by: ${{ evidence: note.evidence }}`}
        </span>
      ) : note.kind === "claim" ? (
        <span className="text-2xs text-warning-foreground">
          <T>Not verified</T>
        </span>
      ) : null}
    </span>
  );
}

/** The agent's brief in the files column: its summary, then its notes, the urgent kinds first. */
export function ChangeBriefSection({
  brief,
  onOpenNote,
}: {
  brief: ChangeBrief;
  onOpenNote: (note: ChangeBriefNote) => void;
}) {
  const labels = useBriefKindLabels();
  const urgent = brief.notes.some((note) => note.kind === "yours" || note.kind === "unsure");
  const [storedFold, setStoredFold] = useLocalStorage(BRIEF_FOLD_STORAGE_KEY, true, Schema.Boolean);
  // A brief holding something left for the reader or doubted opens itself, whatever was stored.
  const [chosenFold, setChosenFold] = useState<boolean | null>(null);
  const folded = chosenFold ?? (urgent ? false : storedFold);
  const setFolded = (next: boolean) => {
    setChosenFold(next);
    if (!urgent) setStoredFold(next);
  };
  const FoldIcon = folded ? ChevronRightIcon : ChevronDownIcon;
  const notes = BRIEF_KIND_ORDER.flatMap((kind) =>
    brief.notes.filter((note) => note.kind === kind),
  );
  return (
    <section className="flex shrink-0 flex-col border-b border-border/60 pb-1.5">
      <button
        type="button"
        aria-expanded={!folded}
        className="flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-left text-2xs font-medium text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={() => setFolded(!folded)}
      >
        <FoldIcon aria-hidden className="size-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          <T>Agent's brief</T>
        </span>
        <span className="tabular-nums">{notes.length}</span>
      </button>
      {folded ? null : (
        <>
          {brief.summary ? (
            <p className="px-2 pb-1 text-xs leading-snug text-foreground">{brief.summary}</p>
          ) : null}
          {notes.map((note) => {
            const slash = note.path?.lastIndexOf("/") ?? -1;
            const name = note.path?.slice(slash + 1);
            const body = (
              <>
                <ChangeBriefNoteBody note={note} label={labels[note.kind]} clamp />
                {name ? (
                  <span className="truncate font-mono text-3xs text-muted-foreground">
                    {note.line === undefined ? name : `${name}:${note.line}`}
                  </span>
                ) : null}
              </>
            );
            const key = `${note.kind}:${note.path ?? ""}:${note.line ?? 0}:${note.text}`;
            return note.path === undefined ? (
              <div key={key} className="flex shrink-0 flex-col gap-0.5 px-2 py-1">
                {body}
              </div>
            ) : (
              <button
                key={key}
                type="button"
                className="flex shrink-0 flex-col gap-0.5 rounded-md px-2 py-1 text-left outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => onOpenNote(note)}
              >
                {body}
              </button>
            );
          })}
        </>
      )}
    </section>
  );
}
