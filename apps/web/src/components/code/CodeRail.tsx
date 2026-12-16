import type { GitStatus } from "@pierre/trees";
import type { ThreadGitRepository } from "@t3tools/client-runtime/state/thread-repositories";
import type { EnvironmentId, ReviewDiffFileStat, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import type { ChangeBrief } from "@t3tools/shared/changeBrief";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  EyeIcon,
  FileDiffIcon,
  FilesIcon,
  GitGraphIcon,
  SearchIcon,
} from "lucide-react";
import { Schema } from "effect";
import { type CSSProperties, memo, useState } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { joinDiffFilePath, resolveDiffPathForWorkspace } from "~/diffFileActions";
import {
  selectThreadDiffPanelSelection,
  selectThreadGitRepositoryPath,
  useDiffPanelStore,
} from "~/diffPanelStore";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { isElectron } from "~/env";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import type { FileTabMode } from "~/rightPanelStore";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

import { DiffStatLabel } from "../chat/DiffStatLabel";
import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import FileBrowserPanel from "../files/FileBrowserPanel";
import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { briefAttention } from "./changeBrief";
import { CHANGE_GROUPS, type ChangeGroup, changeGroupOf } from "./changeGroups";
import { reviewWalk } from "./reviewWalk";
import { CODE_RAIL_DEFAULT_WIDTH } from "./codeLayout";
import { CommitList } from "./CommitList";
import { ContentSearch, EMPTY_CONTENT_SEARCH } from "./ContentSearch";
import { FilesColumnToggle } from "./FilesColumnToggle";
import { RunningSection } from "./RunningSection";
import { useThreadChanges } from "./useThreadChanges";
import { diffGitRepository, useThreadGitRepositories } from "./useThreadGitRepositories";

const CODE_RAIL_WIDTH_STORAGE_KEY = "t3code:code-rail-width";
const CODE_RAIL_MIN_WIDTH = 220;
const RAIL_VIEW_STORAGE_KEY = "t3code:code-rail-view";
const RAIL_VIEWS = ["changes", "files", "search", "commits"] as const;
const RailView = Schema.Literals(RAIL_VIEWS);
const RAIL_VIEW_ICONS = {
  changes: FileDiffIcon,
  files: FilesIcon,
  search: SearchIcon,
  commits: GitGraphIcon,
};
const CODE_RAIL_MAX_WIDTH = 480;

interface CodeRailProps {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  /** The thread's folder: the file tree's root, and what opened paths are relative to. */
  readonly cwd: string;
  readonly projectName: string;
  readonly workspaceMutationId: string | null;
  readonly workspaceRevision: string | null;
  /** The open file tab's path, or null while another kind of surface is showing. */
  readonly activeFilePath: string | null;
  readonly activeFileRevealId: number;
  readonly changesActive: boolean;
  /** The agent's latest account of its change, or null when it handed none in. */
  readonly brief: ChangeBrief | null;
  /** The running turn's latest file edit, or null between turns. */
  readonly agentEditPath: string | null;
  readonly onOpenFile: (relativePath: string, tabMode?: FileTabMode) => void;
  readonly onOpenFileAtLine: (relativePath: string, line: number) => void;
  /** Shows the Changes diff, scrolled to `path` when one is given (named from the repository root). */
  readonly onShowChanges: (path: string | null) => void;
  readonly onHide: () => void;
  /** The thread's terminals with a live process, for the Running block. */
  readonly runningTerminals: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly onOpenTerminal: (terminalId: string) => void;
}

function changeStatus(file: ReviewDiffFileStat): GitStatus {
  switch (file.changeType) {
    case "new":
      return "added";
    case "deleted":
      return "deleted";
    case "rename-pure":
    case "rename-changed":
      return "renamed";
    default:
      return "modified";
  }
}

const STATUS_CLASS: Partial<Record<GitStatus, string>> = {
  added: "text-diff-addition-foreground",
  deleted: "text-diff-deletion-foreground",
};

/** One changed file in the Changes list. */
function ChangeRow(props: {
  readonly file: ReviewDiffFileStat;
  readonly status: GitStatus;
  readonly attention: ReturnType<typeof briefAttention>;
  readonly shown: boolean;
  readonly agentEditing: boolean;
  readonly onSelect: () => void;
}) {
  const gt = useGT();
  const theme = useRenderedAppearance();
  const { file, status } = props;
  const slash = file.path.lastIndexOf("/");
  const name = slash === -1 ? file.path : file.path.slice(slash + 1);
  const directory = slash === -1 ? "" : file.path.slice(0, slash);
  const statusLabel: Partial<Record<GitStatus, string>> = {
    added: gt`Added`,
    deleted: gt`Deleted`,
    modified: gt`Modified`,
    renamed: gt`Renamed`,
  };
  return (
    <button
      type="button"
      aria-current={props.shown ? "true" : undefined}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        props.shown && "bg-foreground/12",
      )}
      onClick={props.onSelect}
    >
      <PierreEntryIcon pathValue={file.path} kind="file" theme={theme} />
      <span
        aria-label={`${name}, ${statusLabel[status] ?? ""}`}
        className={cn(
          "shrink-0 truncate",
          STATUS_CLASS[status],
          status === "deleted" && "line-through",
        )}
      >
        {name}
      </span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{directory}</span>
      {props.agentEditing ? (
        <span
          role="img"
          aria-label={gt`The agent is editing this file`}
          className="size-1.5 shrink-0 rounded-full bg-primary"
        />
      ) : null}
      {props.attention === "read" ? (
        <EyeIcon
          role="img"
          aria-label={gt`The agent says to read this closely`}
          className="size-3 shrink-0 text-warning-foreground"
        />
      ) : null}
      <DiffStatLabel
        additions={file.additions}
        deletions={file.deletions}
        layout="inline"
        className="shrink-0 text-2xs"
      />
    </button>
  );
}

/** Names the repository the rows below it belong to, once the list spans more than one. */
function RepositoryHeading(props: { readonly name: string; readonly className?: string }) {
  return (
    <h3
      className={cn(
        "mt-1 flex h-6 shrink-0 items-center px-2 text-2xs font-medium text-muted-foreground",
        props.className,
      )}
    >
      <span className="min-w-0 truncate">{props.name}</span>
    </h3>
  );
}

interface BesideRepositoriesProps {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly workspaceRevision: string | null;
  readonly threadFolderIsRepo: boolean;
  readonly brief: ChangeBrief | null;
  readonly activeFilePath: string | null;
  readonly agentEditPath: string | null;
  readonly onShowChanges: (path: string | null) => void;
}

/**
 * The changes of the thread's other repositories (nested or tracked ones), as the diff panel's
 * repository menu lists them. Mounted only while the Changes view shows.
 */
function BesideRepositoryChanges(props: BesideRepositoriesProps) {
  const thread = useQuietThreadShell(props.threadRef);
  const project = useProject(
    thread === null ? null : { environmentId: props.environmentId, projectId: thread.projectId },
  );
  const { repositories, changed } = useThreadGitRepositories({
    environmentId: props.environmentId,
    threadRef: props.threadRef,
    projectId: thread?.projectId ?? null,
    worktreePath: thread?.worktreePath ?? null,
    threadCwd: props.cwd,
    tracksFolders: (project?.trackedFolders?.length ?? 0) > 0,
    enabled: true,
  });
  const savedRepositoryPath = useDiffPanelStore((state) =>
    selectThreadGitRepositoryPath(state, props.threadRef),
  );
  const diffRepository = diffGitRepository(
    repositories,
    savedRepositoryPath,
    props.threadFolderIsRepo,
  );
  return (
    <>
      {repositories
        .filter((repository) => repository.cwd !== props.cwd)
        .map((repository) => (
          <RepositoryChanges
            key={repository.repositoryPath}
            {...props}
            repository={repository}
            diffSelected={diffRepository?.repositoryPath === repository.repositoryPath}
            changedByThread={changed.some(
              (entry) => entry.repositoryPath === repository.repositoryPath,
            )}
          />
        ))}
    </>
  );
}

function RepositoryChanges(
  props: BesideRepositoriesProps & {
    readonly repository: ThreadGitRepository;
    readonly diffSelected: boolean;
    readonly changedByThread: boolean;
  },
) {
  const { repository } = props;
  const changes = useThreadChanges({
    environmentId: props.environmentId,
    threadRef: props.threadRef,
    cwd: repository.cwd,
    workspaceRevision: props.workspaceRevision,
    enabled: true,
    diffSelected: props.diffSelected,
    beside: props.changedByThread ? "changed" : "unchanged",
  });
  if (changes.files.length === 0) return null;
  const root = changes.repositoryRoot ?? repository.cwd;
  const showFile = (path: string) => {
    if (!props.diffSelected) {
      useDiffPanelStore.getState().selectGitRepository(props.threadRef, repository.repositoryPath);
    }
    props.onShowChanges(path);
  };
  return (
    <div data-repository-changes className="flex shrink-0 flex-col">
      <RepositoryHeading name={repository.name} />
      {changes.files.map((file) => {
        // Named from the thread's folder, as open file tabs and the brief name files.
        const workspacePath = resolveDiffPathForWorkspace({
          filePath: joinDiffFilePath(root, file.path),
          workspaceRoot: props.cwd,
          repositoryRoot: undefined,
        });
        return (
          <ChangeRow
            key={`${file.previousPath ?? ""}\u0000${file.path}`}
            file={file}
            status={changeStatus(file)}
            attention={
              workspacePath === null ? undefined : briefAttention(props.brief, [workspacePath])
            }
            shown={workspacePath !== null && workspacePath === props.activeFilePath}
            agentEditing={workspacePath !== null && workspacePath === props.agentEditPath}
            onSelect={() => showFile(file.path)}
          />
        );
      })}
    </div>
  );
}

/**
 * The code layout's leading column: the files changed on the thread's branch, then the
 * repository tree. It stays put while the panel beside it switches between the diff and files.
 */
const CodeRail = memo(function CodeRail(props: CodeRailProps) {
  const gt = useGT();
  const railArea = workspaceAreaProps("files", 3.5, gt`Files`);
  const { width, handlers } = useResizableWidth({
    storageKey: CODE_RAIL_WIDTH_STORAGE_KEY,
    defaultWidth: CODE_RAIL_DEFAULT_WIDTH,
    minWidth: CODE_RAIL_MIN_WIDTH,
    maxWidth: CODE_RAIL_MAX_WIDTH,
    edge: "right",
  });
  const diffRepositoryPath = useDiffPanelStore((state) =>
    selectThreadGitRepositoryPath(state, props.threadRef),
  );
  const changes = useThreadChanges({
    environmentId: props.environmentId,
    threadRef: props.threadRef,
    cwd: props.cwd,
    workspaceRevision: props.workspaceRevision,
    enabled: true,
    diffSelected: diffRepositoryPath === null,
  });
  // The rows above any other repository's are the thread folder's, which the diff must read.
  const showThreadFolderChanges = (path: string | null) => {
    if (diffRepositoryPath !== null) {
      useDiffPanelStore.getState().selectGitRepository(props.threadRef, null);
    }
    props.onShowChanges(path);
  };
  const rows = changes.files.map((file) => {
    const workspacePath = resolveDiffPathForWorkspace({
      filePath: file.path,
      workspaceRoot: props.cwd,
      repositoryRoot: changes.repositoryRoot,
    });
    const attention = briefAttention(props.brief, [file.path, workspacePath]);
    const pathGroup = changeGroupOf(file.path);
    // The agent may send a file to the folded group, but never a contract or schema.
    const group: ChangeGroup =
      attention === "skip" && pathGroup !== "interface" ? "mechanical" : pathGroup;
    return { file, workspacePath, status: changeStatus(file), group, attention };
  });
  // Lockfiles, catalogs and snapshots rarely need reading, so their group starts folded.
  const viewLabels: Record<(typeof RAIL_VIEWS)[number], string> = {
    changes: gt`Changes`,
    files: gt`Files`,
    search: gt`Search`,
    commits: gt`Commits`,
  };
  // The diff also shows single commits, which are not the review of the whole branch.
  const reviewShown =
    useDiffPanelStore(
      (state) => selectThreadDiffPanelSelection(state.byThreadKey, props.threadRef).kind,
    ) === "branch" &&
    props.changesActive &&
    diffRepositoryPath === null;
  const [contentSearch, setContentSearch] = useState(EMPTY_CONTENT_SEARCH);
  const [view, setView] = useLocalStorage(RAIL_VIEW_STORAGE_KEY, "changes", RailView);
  const [folded, setFolded] = useState<ReadonlySet<ChangeGroup>>(() => new Set(["mechanical"]));
  const groups = CHANGE_GROUPS.map((group) => ({
    group,
    rows: rows
      .filter((row) => row.group === group)
      .toSorted((a, b) => Number(b.attention === "read") - Number(a.attention === "read")),
  })).filter((entry) => entry.rows.length > 0);
  const grouped = groups.length > 1;
  const walk = reviewWalk(
    groups.flatMap((entry) =>
      entry.rows.map((row) => ({ ...row, deleted: row.status === "deleted" })),
    ),
    props.brief,
  );
  const [walkIndex, setWalkIndex] = useState<number | null>(null);
  const walkAt = walkIndex !== null && walkIndex < walk.stops.length ? walkIndex : null;
  const stepWalk = (delta: 1 | -1) => {
    const count = walk.stops.length;
    const next = walkAt === null ? (delta === 1 ? 0 : count - 1) : (walkAt + delta + count) % count;
    const stop = walk.stops[next];
    if (stop === undefined) return;
    setWalkIndex(next);
    if (stop.line === undefined) props.onOpenFile(stop.path);
    else props.onOpenFileAtLine(stop.path, stop.line);
  };
  const walkLabel =
    walk.skipped === 0
      ? gt`Steps through the places worth reading.`
      : gt`Steps through the places worth reading. ${{ count: walk.skipped }} files are passed over.`;
  const additions = changes.files.reduce((total, file) => total + file.additions, 0);
  const deletions = changes.files.reduce((total, file) => total + file.deletions, 0);
  const treeStatuses = rows.flatMap((row) =>
    row.workspacePath === null || row.status === "deleted"
      ? []
      : [{ path: row.workspacePath, status: row.status }],
  );
  return (
    <aside
      {...railArea}
      data-code-rail
      className="relative flex h-full min-h-0 shrink-0 flex-col border-r border-border bg-background"
      style={
        {
          [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
          width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
        } as CSSProperties
      }
    >
      <div
        className={cn(
          "flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center gap-2 pr-2 pl-2.5",
          isElectron && "drag-region",
          COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
        )}
      >
        <div
          role="tablist"
          aria-label={gt`Files column view`}
          className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]"
        >
          {RAIL_VIEWS.map((entry) => {
            const Icon = RAIL_VIEW_ICONS[entry];
            return (
              <SharedTooltipTrigger
                key={entry}
                render={
                  <button
                    type="button"
                    role="tab"
                    aria-selected={view === entry}
                    aria-label={viewLabels[entry]}
                    className={cn(
                      "relative flex size-7 shrink-0 items-center justify-center rounded-md outline-hidden hover:bg-foreground/7 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                      view === entry
                        ? "text-foreground after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground"
                        : "text-muted-foreground",
                    )}
                    onClick={() => setView(entry)}
                  />
                }
                label={viewLabels[entry]}
                side="bottom"
              >
                <Icon aria-hidden className="size-4" />
                {entry === "changes" && changes.files.length > 0 ? (
                  <span className="absolute -top-0.5 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-2xs leading-none text-primary-foreground tabular-nums">
                    {changes.files.length}
                  </span>
                ) : null}
              </SharedTooltipTrigger>
            );
          })}
        </div>
        <span className="min-w-0 flex-1" />
        <FilesColumnToggle shown onToggle={props.onHide} />
      </div>
      <div className="flex h-7 shrink-0 items-center px-3.5 text-xs font-medium">
        <span className="min-w-0 flex-1 truncate">
          {view === "files" ? props.projectName : viewLabels[view]}
        </span>
        {view === "changes" && walk.stops.length > 0 ? (
          <div data-review-walk className="flex shrink-0 items-center gap-0.5">
            <span className="pr-1 font-normal text-muted-foreground tabular-nums">
              {(walkAt ?? -1) + 1}/{walk.stops.length}
            </span>
            <SharedTooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={gt`Previous place worth reading`}
                  onClick={() => stepWalk(-1)}
                />
              }
              label={walkLabel}
              side="bottom"
            >
              <ChevronUpIcon />
            </SharedTooltipTrigger>
            <SharedTooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={gt`Next place worth reading`}
                  onClick={() => stepWalk(1)}
                />
              }
              label={walkLabel}
              side="bottom"
            >
              <ChevronDownIcon />
            </SharedTooltipTrigger>
          </div>
        ) : null}
      </div>
      {view === "changes" ? (
        <div className="group/changes flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-2">
          <button
            type="button"
            aria-current={reviewShown ? "true" : undefined}
            className={cn(
              "flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              reviewShown && "bg-foreground/12",
            )}
            onClick={() => showThreadFolderChanges(null)}
          >
            <span className="min-w-0 flex-1 truncate font-medium">
              <T>Review</T>
            </span>
            {changes.files.length > 0 ? (
              <DiffStatLabel
                additions={additions}
                deletions={deletions}
                layout="inline"
                className="text-2xs"
              />
            ) : null}
          </button>
          {changes.files.length > 0 ? (
            <RepositoryHeading
              name={props.projectName}
              className="hidden group-has-[[data-repository-changes]]/changes:flex"
            />
          ) : null}
          {groups.map(({ group, rows: groupRows }) => {
            const headed = grouped && group === "mechanical";
            const isFolded = headed && folded.has(group);
            const FoldIcon = isFolded ? ChevronRightIcon : ChevronDownIcon;
            return (
              <div key={group} className="flex shrink-0 flex-col">
                {headed ? (
                  <button
                    type="button"
                    aria-expanded={!isFolded}
                    className="mt-1 flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-left text-2xs font-medium text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    onClick={() =>
                      setFolded((current) => {
                        const next = new Set(current);
                        if (!next.delete(group)) next.add(group);
                        return next;
                      })
                    }
                  >
                    <FoldIcon aria-hidden className="size-3 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">
                      <T>Generated and mechanical</T>
                    </span>
                    <span className="tabular-nums">{groupRows.length}</span>
                  </button>
                ) : null}
                {isFolded
                  ? null
                  : groupRows.map(({ file, workspacePath, status, attention }) => (
                      <ChangeRow
                        key={`${file.previousPath ?? ""}\u0000${file.path}`}
                        file={file}
                        status={status}
                        attention={attention}
                        shown={workspacePath !== null && workspacePath === props.activeFilePath}
                        agentEditing={
                          workspacePath !== null && workspacePath === props.agentEditPath
                        }
                        onSelect={() => showThreadFolderChanges(file.path)}
                      />
                    ))}
              </div>
            );
          })}
          {changes.error ? (
            <button
              type="button"
              onClick={changes.refresh}
              className="px-2 py-1 text-left text-xs leading-relaxed text-destructive"
            >
              {gt`${{ error: changes.error }} Click to retry.`}
            </button>
          ) : !changes.isRepo ? (
            <p className="px-2 py-1 text-xs text-muted-foreground group-has-[[data-repository-changes]]/changes:hidden">
              <T>This folder is not a Git repository.</T>
            </p>
          ) : !changes.loaded ? (
            <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
              <T>Loading changes…</T>
            </p>
          ) : changes.files.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground group-has-[[data-repository-changes]]/changes:hidden">
              <T>No changes on this branch yet.</T>
            </p>
          ) : null}
          <BesideRepositoryChanges
            environmentId={props.environmentId}
            threadRef={props.threadRef}
            cwd={props.cwd}
            workspaceRevision={props.workspaceRevision}
            threadFolderIsRepo={changes.isRepo}
            brief={props.brief}
            activeFilePath={props.activeFilePath}
            agentEditPath={props.agentEditPath}
            onShowChanges={props.onShowChanges}
          />
        </div>
      ) : view === "files" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <FileBrowserPanel
            key={`${props.environmentId}:${props.cwd}`}
            environmentId={props.environmentId}
            cwd={props.cwd}
            projectName={props.projectName}
            selectedPath={props.activeFilePath}
            selectedPathRevealId={props.activeFileRevealId}
            onOpenFile={props.onOpenFile}
            workspaceMutationId={props.workspaceMutationId}
            gitStatuses={treeStatuses}
          />
        </div>
      ) : view === "search" ? (
        <ContentSearch
          key={`${props.environmentId}:${props.cwd}`}
          environmentId={props.environmentId}
          cwd={props.cwd}
          state={contentSearch}
          onChange={setContentSearch}
          onOpenFile={props.onOpenFileAtLine}
        />
      ) : (
        <CommitList
          environmentId={props.environmentId}
          threadRef={props.threadRef}
          cwd={props.cwd}
          workspaceRevision={props.workspaceRevision}
          statusRevision={changes.statusRevision}
          changesActive={props.changesActive}
          onShowChanges={() => props.onShowChanges(null)}
        />
      )}
      <RunningSection
        environmentId={props.environmentId}
        threadId={props.threadRef.threadId}
        terminals={props.runningTerminals}
        onOpenTerminal={props.onOpenTerminal}
      />
      <RightPanelResizeHandle
        handlers={handlers}
        className="left-full"
        label={gt`Resize files column`}
      />
    </aside>
  );
});

export default CodeRail;
