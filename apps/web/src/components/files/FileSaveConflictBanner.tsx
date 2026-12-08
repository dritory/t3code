import { T } from "gt-react";

import { Button } from "~/components/ui/button";

import {
  type FileSaveTarget,
  resolveFileSaveConflict,
  useFileSaveConflict,
} from "./fileSaveSessions";

/** Shown above a file's editor while its draft is unsaved because the file changed on disk. */
export function FileSaveConflictBanner({
  target,
  onLoad,
}: {
  readonly target: FileSaveTarget;
  /** Runs once the draft is dropped, for an editor that has to let go of text it holds itself. */
  readonly onLoad?: () => void;
}) {
  if (!useFileSaveConflict(target)) return null;
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-1.5 text-xs"
    >
      <span className="min-w-0 flex-1 basis-56 text-muted-foreground">
        <T>The file changed on disk while you were editing, so your changes are not saved.</T>
      </span>
      <Button
        size="xs"
        variant="outline"
        onClick={() => {
          resolveFileSaveConflict(target, "load");
          onLoad?.();
        }}
      >
        <T>Load the file and drop my changes</T>
      </Button>
      <Button size="xs" variant="outline" onClick={() => resolveFileSaveConflict(target, "keep")}>
        <T>Keep my version</T>
      </Button>
    </div>
  );
}
