import {
  branchChangesStatusRevision,
  revisionedQuery,
} from "@t3tools/client-runtime/state/revisionedQuery";
import type { EnvironmentId, ReviewDiffFileStat, ScopedThreadRef } from "@t3tools/contracts";

import {
  selectThreadBranchBaseRef,
  useDiffPanelSessionStore,
  useDiffPanelStore,
} from "~/diffPanelStore";
import { useClientSettings } from "~/hooks/useSettings";
import { useFilesystemReadAccess } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";
import { reviewEnvironment } from "~/state/review";
import { vcsEnvironment } from "~/state/vcs";

const NO_FILES: ReadonlyArray<ReviewDiffFileStat> = [];

export interface ThreadChanges {
  readonly files: ReadonlyArray<ReviewDiffFileStat>;
  /** False until the first answer, so an empty list can tell "none" from "not known yet". */
  readonly loaded: boolean;
  readonly isPending: boolean;
  readonly error: string | null;
  /** Changed paths are named from here, which can sit above the thread's folder. */
  readonly repositoryRoot: string | undefined;
  readonly isRepo: boolean;
  /** Changes with Git status, for reads that must follow a commit or checkout. */
  readonly statusRevision: string | undefined;
  readonly refresh: () => void;
}

/**
 * The files changed on a thread's branch, working tree included. It reads the same query, under
 * the same key, as the diff panel's Changes scope, so the two share one fetch and never disagree.
 */
export function useThreadChanges(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly cwd: string | null;
  readonly workspaceRevision: string | null;
  readonly enabled: boolean;
}): ThreadChanges {
  const { environmentId, threadRef, cwd, workspaceRevision } = input;
  const { canReadFiles } = useFilesystemReadAccess(environmentId);
  const defaultIgnoreWhitespace = useClientSettings((settings) => settings.diffIgnoreWhitespace);
  const ignoreWhitespace =
    useDiffPanelSessionStore((state) => state.ignoreWhitespace) ?? defaultIgnoreWhitespace;
  const baseRef = useDiffPanelStore((state) => selectThreadBranchBaseRef(state, threadRef));
  const readCwd = input.enabled && canReadFiles ? cwd : null;
  const status = useEnvironmentQuery(
    readCwd === null ? null : vcsEnvironment.status({ environmentId, input: { cwd: readCwd } }),
  );
  const statusRevision = branchChangesStatusRevision(status.data);
  const preview = useEnvironmentQuery(
    readCwd === null
      ? null
      : revisionedQuery(
          reviewEnvironment.diffPreview({
            environmentId,
            // Key order matches the diff panel's input; the query is keyed by its JSON.
            input: {
              cwd: readCwd,
              ...(baseRef ? { baseRef } : {}),
              ignoreWhitespace,
              metadataOnly: true,
              sourceKind: "branch-range" as const,
            },
          }),
          workspaceRevision,
          statusRevision === undefined ? {} : { detail: statusRevision },
        ),
  );
  const source = preview.data?.sources.find((entry) => entry.kind === "branch-range");
  return {
    files: source?.files ?? NO_FILES,
    loaded: preview.data !== null,
    isPending: preview.isPending,
    error: preview.error,
    repositoryRoot: status.data?.workingTree.rootPath,
    isRepo: status.data?.isRepo ?? true,
    statusRevision,
    refresh: preview.refresh,
  };
}
