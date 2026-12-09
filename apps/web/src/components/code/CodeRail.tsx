import type { GitStatus } from "@pierre/trees";
import type { EnvironmentId, ReviewDiffFileStat, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import type { ChangeBrief } from "@t3tools/shared/changeBrief";
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, PanelLeftCloseIcon } from "lucide-react";
import { type CSSProperties, memo, useState } from "react";

import { resolveDiffPathForWorkspace } from "~/diffFileActions";
import { isElectron } from "~/env";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import type { FileTabMode } from "~/rightPanelStore";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";

import { DiffStatLabel } from "../chat/DiffStatLabel";
import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import FileBrowserPanel from "../files/FileBrowserPanel";
import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { briefAttention, briefPathMatches } from "./changeBrief";
import { ChangeBriefSection } from "./ChangeBriefNotes";
import { CHANGE_GROUPS, type ChangeGroup, changeGroupOf } from "./changeGroups";
import { CODE_RAIL_DEFAULT_WIDTH } from "./codeLayout";
import { useThreadChanges } from "./useThreadChanges";

const CODE_RAIL_WIDTH_STORAGE_KEY = "t3code:code-rail-width";
const CODE_RAIL_MIN_WIDTH = 180;
const CODE_RAIL_MAX_WIDTH = 480;

interface CodeRailProps {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  /** The thread's folder: the file tree's root, and what opened paths are relative to. */
  readonly cwd: string;
  readonly projectName: string;
  readonly workspaceMutationId: string | null;
  readonly workspaceRevision: string | null;
  /** The files the latest turn changed, by path from the thread's folder. */
  readonly latestTurnFiles: ReadonlyArray<{ readonly path: string }>;
  /** The open file tab's path, or null while another kind of surface is showing. */
  readonly activeFilePath: string | null;
  readonly activeFileRevealId: number;
  readonly changesActive: boolean;
  /** The agent's latest account of its change, or null when it handed none in. */
  readonly brief: ChangeBrief | null;
  readonly onOpenFileAtLine: (relativePath: string, line: number | undefined) => void;
  readonly onOpenFile: (relativePath: string, tabMode?: FileTabMode) => void;
  /** Shows the Changes diff, scrolled to `path` when one is given (named from the repository root). */
  readonly onShowChanges: (path: string | null) => void;
  readonly onHide: () => void;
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

const STATUS_LETTER: Partial<Record<GitStatus, string>> = {
  added: "A",
  deleted: "D",
  modified: "M",
  renamed: "R",
};

const STATUS_CLASS: Partial<Record<GitStatus, string>> = {
  added: "text-diff-addition-foreground",
  deleted: "text-diff-deletion-foreground",
  modified: "text-warning-foreground",
  renamed: "text-info-foreground",
};

/**
 * The code layout's leading column: the files changed on the thread's branch, then the
 * repository tree. It stays put while the panel beside it switches between the diff and files.
 */
const CodeRail = memo(function CodeRail(props: CodeRailProps) {
  const gt = useGT();
  const theme = useRenderedAppearance();
  const railArea = workspaceAreaProps("files", 3.5, gt`Files`);
  const { width, handlers } = useResizableWidth({
    storageKey: CODE_RAIL_WIDTH_STORAGE_KEY,
    defaultWidth: CODE_RAIL_DEFAULT_WIDTH,
    minWidth: CODE_RAIL_MIN_WIDTH,
    maxWidth: CODE_RAIL_MAX_WIDTH,
    edge: "right",
  });
  const changes = useThreadChanges({
    environmentId: props.environmentId,
    threadRef: props.threadRef,
    cwd: props.cwd,
    workspaceRevision: props.workspaceRevision,
    enabled: true,
  });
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
  const [folded, setFolded] = useState<ReadonlySet<ChangeGroup>>(() => new Set(["mechanical"]));
  const groups = CHANGE_GROUPS.map((group) => ({
    group,
    rows: rows
      .filter((row) => row.group === group)
      .toSorted((a, b) => Number(b.attention === "read") - Number(a.attention === "read")),
  })).filter((entry) => entry.rows.length > 0);
  const grouped = groups.length > 1;
  const groupLabel: Record<ChangeGroup, string> = {
    interface: gt`Contracts and schemas`,
    code: gt({ context: "group of changed source files" })`Code`,
    test: gt({ context: "group of changed test files" })`Tests`,
    docs: gt({ context: "group of changed documentation files" })`Docs`,
    mechanical: gt`Generated and mechanical`,
  };
  const latestTurnPaths = new Set(props.latestTurnFiles.map((file) => file.path));
  const additions = changes.files.reduce((total, file) => total + file.additions, 0);
  const deletions = changes.files.reduce((total, file) => total + file.deletions, 0);
  const treeStatuses = rows.flatMap((row) =>
    row.workspacePath === null || row.status === "deleted"
      ? []
      : [{ path: row.workspacePath, status: row.status }],
  );
  const statusLabel: Partial<Record<GitStatus, string>> = {
    added: gt`Added`,
    deleted: gt`Deleted`,
    modified: gt`Modified`,
    renamed: gt`Renamed`,
  };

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
          "flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center gap-2 pr-1.5 pl-3",
          isElectron && "drag-region",
          COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
        )}
      >
        <h2 className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
          <T>Changes</T>
        </h2>
        {changes.files.length > 0 ? (
          <DiffStatLabel
            additions={additions}
            deletions={deletions}
            layout="inline"
            className="text-2xs"
          />
        ) : null}
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={gt`Hide files`}
              onClick={props.onHide}
            />
          }
          label={gt`Hide files`}
        >
          <PanelLeftCloseIcon />
        </SharedTooltipTrigger>
      </div>
      {props.brief ? (
        <div className="flex max-h-[35%] min-h-0 shrink-0 flex-col overflow-y-auto px-1.5">
          <ChangeBriefSection
            brief={props.brief}
            onOpenNote={(note) => {
              const row = rows.find(
                (candidate) =>
                  note.path !== undefined &&
                  briefPathMatches(note.path, [candidate.file.path, candidate.workspacePath]),
              );
              const path = row?.workspacePath ?? note.path;
              if (path !== undefined && path !== null) props.onOpenFileAtLine(path, note.line);
            }}
          />
        </div>
      ) : null}
      <div
        className={cn(
          "flex min-h-0 shrink-0 flex-col overflow-y-auto px-1.5 pb-2",
          props.brief ? "max-h-[30%]" : "max-h-[45%]",
        )}
      >
        <button
          type="button"
          aria-current={props.changesActive ? "true" : undefined}
          className={cn(
            "flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            props.changesActive && "bg-foreground/12",
          )}
          onClick={() => props.onShowChanges(null)}
        >
          <span className="min-w-0 flex-1 truncate">
            <T>All changes</T>
          </span>
          <span className="text-muted-foreground tabular-nums">{changes.files.length}</span>
        </button>
        {groups.map(({ group, rows: groupRows }) => {
          const isFolded = grouped && folded.has(group);
          const FoldIcon = isFolded ? ChevronRightIcon : ChevronDownIcon;
          return (
            <div key={group} className="flex shrink-0 flex-col">
              {grouped ? (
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
                  <span className="min-w-0 flex-1 truncate">{groupLabel[group]}</span>
                  <span className="tabular-nums">{groupRows.length}</span>
                </button>
              ) : null}
              {isFolded
                ? null
                : groupRows.map(({ file, workspacePath, status, attention }) => {
                    const slash = file.path.lastIndexOf("/");
                    const name = slash === -1 ? file.path : file.path.slice(slash + 1);
                    const directory = slash === -1 ? "" : file.path.slice(0, slash);
                    const touched = workspacePath !== null && latestTurnPaths.has(workspacePath);
                    return (
                      <button
                        key={`${file.previousPath ?? ""}\u0000${file.path}`}
                        type="button"
                        className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        onClick={() => {
                          // The file itself, with its changed lines marked, reads better than its diff.
                          if (workspacePath !== null && status !== "deleted")
                            props.onOpenFile(workspacePath);
                          else props.onShowChanges(file.path);
                        }}
                        onDoubleClick={() => {
                          if (workspacePath !== null && status !== "deleted")
                            props.onOpenFile(workspacePath, "kept");
                        }}
                      >
                        <span
                          role="img"
                          aria-label={statusLabel[status]}
                          className={cn(
                            "w-3 shrink-0 text-center font-mono text-3xs",
                            STATUS_CLASS[status],
                          )}
                        >
                          {STATUS_LETTER[status]}
                        </span>
                        <PierreEntryIcon pathValue={file.path} kind="file" theme={theme} />
                        <span
                          className={cn(
                            "shrink-0 truncate",
                            status === "deleted" && "line-through",
                          )}
                        >
                          {name}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">
                          {directory}
                        </span>
                        {attention === "read" ? (
                          <EyeIcon
                            role="img"
                            aria-label={gt`The agent says to read this closely`}
                            className="size-3 shrink-0 text-warning-foreground"
                          />
                        ) : null}
                        {touched ? (
                          <span
                            role="img"
                            aria-label={gt`Changed in the latest turn`}
                            className="size-1.5 shrink-0 rounded-full bg-info"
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
                  })}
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
          <p className="px-2 py-1 text-xs text-muted-foreground">
            <T>This folder is not a Git repository.</T>
          </p>
        ) : !changes.loaded ? (
          <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
            <T>Loading changes…</T>
          </p>
        ) : changes.files.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            <T>No changes on this branch yet.</T>
          </p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col border-t border-border/60">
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
      <RightPanelResizeHandle
        handlers={handlers}
        className="left-full"
        label={gt`Resize files column`}
      />
    </aside>
  );
});

export default CodeRail;
