import {
  threadChangedRepositories,
  threadGitRepositories,
  type ThreadGitRepository,
} from "@t3tools/client-runtime/state/thread-repositories";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";

import { useRetainedScopedValue } from "~/hooks/useRetainedScopedValue";
import { useQuietThreadProjection } from "~/state/entities";
import { filesystemEnvironment } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";

const NO_REPOSITORIES: ReadonlyArray<ThreadGitRepository> = Object.freeze([]);

export interface ThreadGitRepositories {
  /** Every repository the thread can read Git changes of, changed ones first. */
  readonly repositories: ReadonlyArray<ThreadGitRepository>;
  /** The ones a turn of the thread changed. */
  readonly changed: ReadonlyArray<ThreadGitRepository>;
  /** True while the listing of unchanged repositories is still being read. */
  readonly isPending: boolean;
}

/**
 * The repositories a thread's Git views offer besides its folder, as the diff panel's repository
 * menu lists them. While `enabled` is false nothing is fetched and the last listing is kept.
 */
export function useThreadGitRepositories(input: {
  readonly environmentId: EnvironmentId | null;
  /** The server thread, whose turns name the repositories it changed; null for a draft. */
  readonly threadRef: ScopedThreadRef | null;
  readonly projectId: ProjectId | null;
  readonly worktreePath: string | null;
  readonly threadCwd: string | null;
  /** Whether the project has folders besides its own. */
  readonly tracksFolders: boolean;
  readonly enabled: boolean;
}): ThreadGitRepositories {
  const { environmentId, projectId, worktreePath, tracksFolders, enabled } = input;
  const repositoryStructure = useQuietThreadProjection(input.threadRef);
  const readsTaskFolder = tracksFolders && environmentId !== null && worktreePath !== null;
  const readsProjectFolders =
    tracksFolders && environmentId !== null && projectId !== null && worktreePath === null;
  // Unchanged repositories are listed too: work done outside a turn only shows in these scopes.
  const taskFolderQuery = useEnvironmentQuery(
    enabled && readsTaskFolder
      ? filesystemEnvironment.taskFolder({ environmentId, input: { worktreePath } })
      : null,
  );
  const taskFolderData = useRetainedScopedValue(
    readsTaskFolder ? JSON.stringify([environmentId, worktreePath]) : null,
    taskFolderQuery.data,
    !enabled,
  );
  const projectFoldersQuery = useEnvironmentQuery(
    enabled && readsProjectFolders
      ? filesystemEnvironment.listFolders({ environmentId, input: { projectId } })
      : null,
  );
  const projectFoldersData = useRetainedScopedValue(
    readsProjectFolders ? JSON.stringify([environmentId, projectId]) : null,
    projectFoldersQuery.data,
    !enabled,
  );
  const changed =
    repositoryStructure === null
      ? NO_REPOSITORIES
      : threadChangedRepositories(repositoryStructure.projection);
  return {
    repositories: threadGitRepositories({
      changed,
      taskFolder: taskFolderData?.taskFolder ?? null,
      folders: projectFoldersData?.folders ?? null,
      threadCwd: input.threadCwd,
    }),
    changed,
    isPending: taskFolderQuery.isPending || projectFoldersQuery.isPending,
  };
}

/**
 * The repository the diff panel's Git scopes read, or null for the thread's folder. A folder that
 * is not a repository itself falls to the first one listed.
 */
export function diffGitRepository(
  repositories: ReadonlyArray<ThreadGitRepository>,
  savedRepositoryPath: string | null,
  threadFolderIsRepo: boolean,
): ThreadGitRepository | null {
  return (
    repositories.find((repository) => repository.repositoryPath === savedRepositoryPath) ??
    (threadFolderIsRepo ? null : (repositories[0] ?? null))
  );
}
