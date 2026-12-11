import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";

import { resolveDiffPathForWorkspace } from "~/diffFileActions";

/** The file edit the running turn made last, with its file named from the workspace root. */
export function latestAgentEdit(
  items: ThreadStructure["turnItems"],
  activeRunId: string | null,
  workspaceRoot: string | undefined,
): { readonly itemId: string; readonly path: string } | null {
  if (activeRunId === null) return null;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item === undefined || item.type !== "file_change" || item.runId !== activeRunId) continue;
    const path = resolveDiffPathForWorkspace({
      filePath: item.changes?.at(-1)?.path ?? item.fileName,
      workspaceRoot,
      repositoryRoot: undefined,
    });
    if (path !== null) return { itemId: item.id, path };
  }
  return null;
}
