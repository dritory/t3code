import {
  branchChangesStatusRevision,
  revisionedQuery,
} from "@t3tools/client-runtime/state/revisionedQuery";
import type {
  EnvironmentId,
  ReviewDiffFileStat,
  ScopedThreadRef,
  VcsStatusResult,
} from "@t3tools/contracts";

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
  /** The base the branch is compared with, when the diff panel's remembered one applies. */
  readonly baseRef: string | null;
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
  /** Whether the diff panel reads this checkout; its remembered base ref belongs to that one. */
  readonly diffSelected: boolean;
  /**
   * A repository beside the thread's folder, one of possibly many: its status leaves out the
   * remote, and one the thread never changed is diffed only once its status shows it may differ.
   */
  readonly beside?: "changed" | "unchanged";
}): ThreadChanges {
  const { environmentId, threadRef, cwd, workspaceRevision, diffSelected, beside } = input;
  const { canReadFiles } = useFilesystemReadAccess(environmentId);
  const defaultIgnoreWhitespace = useClientSettings((settings) => settings.diffIgnoreWhitespace);
  const ignoreWhitespace =
    useDiffPanelSessionStore((state) => state.ignoreWhitespace) ?? defaultIgnoreWhitespace;
  const rememberedBaseRef = useDiffPanelStore((state) =>
    selectThreadBranchBaseRef(state, threadRef),
  );
  const baseRef = diffSelected ? rememberedBaseRef : null;
  const readCwd = input.enabled && canReadFiles ? cwd : null;
  const status = useEnvironmentQuery(
    readCwd === null
      ? null
      : vcsEnvironment.status({
          environmentId,
          input: beside ? { cwd: readCwd, includeRemote: false } : { cwd: readCwd },
        }),
  );
  const statusRevision = branchChangesStatusRevision(status.data);
  const readsDiff = beside !== "unchanged" || diffSelected || mayHaveBranchChanges(status.data);
  const preview = useEnvironmentQuery(
    readCwd === null || !readsDiff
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
    baseRef,
    refresh: preview.refresh,
  };
}

// Status without the remote has no branch totals; a clean default branch is the one case it can
// rule out. Commits on it that were never pushed are missed, unless a turn changed the repository.
function mayHaveBranchChanges(status: VcsStatusResult | null): boolean {
  return status !== null && status.isRepo && (status.hasWorkingTreeChanges || !status.isDefaultRef);
}
