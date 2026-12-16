import { revisionedQuery } from "@t3tools/client-runtime/state/revisionedQuery";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";

import { resolveDiffPathForWorkspace } from "~/diffFileActions";
import { selectThreadGitRepositoryPath, useDiffPanelStore } from "~/diffPanelStore";
import { useEnvironmentQuery } from "~/state/query";
import { reviewEnvironment } from "~/state/review";

import {
  fileChangeMarks,
  fileChangeMarksCss,
  type FileChangeMarks,
  type RemovedLines,
} from "./fileChangeMarks";
import { useThreadChanges } from "./useThreadChanges";

export interface FileChangeMarksView {
  readonly css: string;
  readonly removed: ReadonlyArray<RemovedLines>;
  readonly marks: FileChangeMarks | null;
}

const NO_MARKS: FileChangeMarksView = { css: "", removed: [], marks: null };

/**
 * What the thread's branch changed in an open file: CSS for its gutter and the lines it removed.
 * Empty while `revision` is undefined (marks are off) or the file is unchanged.
 */
export function useFileChangeMarks(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly cwd: string | null;
  readonly relativePath: string | null;
  readonly revision: string | null | undefined;
}): FileChangeMarksView {
  const { environmentId, threadRef, cwd, relativePath, revision } = input;
  const enabled = revision !== undefined && relativePath !== null;
  const diffRepositoryPath = useDiffPanelStore((state) =>
    selectThreadGitRepositoryPath(state, threadRef),
  );
  const changes = useThreadChanges({
    environmentId,
    threadRef,
    cwd,
    workspaceRevision: revision ?? null,
    enabled,
    diffSelected: diffRepositoryPath === null,
  });
  const { baseRef } = changes;
  const file =
    enabled && cwd !== null
      ? changes.files.find(
          (candidate) =>
            candidate.changeType !== "deleted" &&
            resolveDiffPathForWorkspace({
              filePath: candidate.path,
              workspaceRoot: cwd,
              repositoryRoot: changes.repositoryRoot,
            }) === relativePath,
        )
      : undefined;
  const patch = useEnvironmentQuery(
    file === undefined || cwd === null
      ? null
      : revisionedQuery(
          reviewEnvironment.diffPreview({
            environmentId,
            input: {
              cwd,
              ...(baseRef ? { baseRef } : {}),
              sourceKind: "branch-range" as const,
              file: {
                path: file.path,
                previousPath: file.previousPath,
                sourceKind: "branch-range" as const,
                ...(file.changeType ? { changeType: file.changeType } : {}),
              },
            },
          }),
          revision,
          { detail: `${changes.statusRevision ?? ""}:${file.additions}:${file.deletions}` },
        ),
  );
  const diff = patch.data?.sources.find((source) => source.kind === "branch-range")?.diff;
  // A new file is all additions, which marks nothing worth seeing.
  if (file === undefined || file.changeType === "new" || !diff) return NO_MARKS;
  const marks = fileChangeMarks(diff);
  return { css: fileChangeMarksCss(marks), removed: marks.removed, marks };
}
