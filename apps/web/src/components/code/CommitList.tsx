import { revisionedQuery } from "@t3tools/client-runtime/state/revisionedQuery";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { T, useMessages } from "gt-react";

import {
  selectThreadBranchBaseRef,
  selectThreadDiffPanelSelection,
  useDiffPanelStore,
} from "~/diffPanelStore";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";
import { useEnvironmentQuery } from "~/state/query";
import { reviewEnvironment } from "~/state/review";

import { formatRelativeTimeLabel } from "../../timestampFormat";
import { layoutCommitGraph } from "./commitGraph";

const ROW_HEIGHT = 28;
const LANE_WIDTH = 12;
const NO_EDGES: ReadonlyArray<{ from: number; to: number }> = [];
const HEAD_EDGE = [{ from: 0, to: 0 }];
const LANE_COLORS = [
  "text-info-foreground",
  "text-success-foreground",
  "text-warning-foreground",
  "text-destructive-foreground",
  "text-muted-foreground",
];
const laneColor = (lane: number) => LANE_COLORS[lane % LANE_COLORS.length];

const ROW_CLASS =
  "flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** The files column's commits view: the branch's commits, each opening its own diff in Review. */
export function CommitList(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly workspaceRevision: string | null;
  readonly statusRevision: string | undefined;
  /** Whether the code column shows the diff, so a row can mark itself as the one on screen. */
  readonly changesActive: boolean;
  readonly onShowChanges: () => void;
}) {
  const messages = useMessages();
  const baseRef = useDiffPanelStore((state) => selectThreadBranchBaseRef(state, props.threadRef));
  const selection = useDiffPanelStore((state) =>
    selectThreadDiffPanelSelection(state.byThreadKey, props.threadRef),
  );
  const commits = useEnvironmentQuery(
    revisionedQuery(
      reviewEnvironment.branchCommits({
        environmentId: props.environmentId,
        input: { cwd: props.cwd, ...(baseRef ? { baseRef } : {}) },
      }),
      props.workspaceRevision,
      props.statusRevision === undefined ? {} : { detail: props.statusRevision },
    ),
    messages,
  );
  const shows = (kind: "unstaged" | "commit", sha?: string) =>
    props.changesActive &&
    selection.kind === kind &&
    (selection.kind !== "commit" || selection.sha === sha);
  const list = commits.data?.commits ?? [];
  const graph = layoutCommitGraph(
    list.map((commit, index) => ({
      sha: commit.sha,
      // A server that sends no parents lists one line of history.
      parents: commit.parents ?? (list[index + 1] ? [list[index + 1]!.sha] : []),
    })),
  );
  const base = commits.data?.base;
  const baseLane = base ? Math.max(graph.open.indexOf(base.sha), 0) : 0;
  const width = graph.laneCount * LANE_WIDTH;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-2">
      <button
        type="button"
        aria-current={shows("unstaged") ? "true" : undefined}
        className={cn(ROW_CLASS, shows("unstaged") && "bg-foreground/12")}
        onClick={() => {
          // Showing the diff resets it to the whole branch, so the scope is picked after.
          props.onShowChanges();
          useDiffPanelStore.getState().selectGitScope(props.threadRef, "unstaged");
        }}
      >
        <GraphCell
          width={width}
          lane={0}
          hollow
          above={NO_EDGES}
          below={list.length > 0 || base ? HEAD_EDGE : NO_EDGES}
        />
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          <T>Uncommitted changes</T>
        </span>
      </button>
      {list.map((commit, index) => {
        const row = graph.rows[index]!;
        const refs = commit.refs ?? [];
        return (
          <SharedTooltipTrigger
            key={commit.sha}
            render={
              <button
                type="button"
                aria-current={shows("commit", commit.sha) ? "true" : undefined}
                className={cn(ROW_CLASS, shows("commit", commit.sha) && "bg-foreground/12")}
                onClick={() => {
                  props.onShowChanges();
                  useDiffPanelStore.getState().selectCommit(props.threadRef, commit.sha, null);
                }}
              />
            }
            label={
              <span className="flex flex-col gap-0.5">
                <span>{commit.subject}</span>
                <span className="text-muted-foreground">
                  {[commit.author, commit.sha.slice(0, 7), ...refs].filter(Boolean).join(" · ")}
                </span>
              </span>
            }
            side="right"
            className="max-w-80"
          >
            <GraphCell width={width} lane={row.lane} above={row.above} below={row.below} />
            <span className="min-w-16 flex-1 truncate">{commit.subject}</span>
            {refs.slice(0, 1).map((ref) => (
              <RefChip key={ref} name={ref} />
            ))}
            <span className="shrink-0 text-2xs text-muted-foreground tabular-nums">
              {formatRelativeTimeLabel(commit.committedAt, undefined, messages)}
            </span>
          </SharedTooltipTrigger>
        );
      })}
      {base && !commits.data?.truncated ? (
        <button type="button" className={ROW_CLASS} onClick={props.onShowChanges}>
          <GraphCell
            width={width}
            lane={baseLane}
            above={graph.open.flatMap((sha, lane) =>
              sha === null ? [] : [{ from: lane, to: sha === base.sha ? baseLane : lane }],
            )}
            below={NO_EDGES}
          />
          <RefChip name={base.ref} />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            <T>where this branch started</T>
          </span>
        </button>
      ) : null}
      {commits.error ? (
        <p className="px-2 py-1 text-xs leading-relaxed text-destructive">{commits.error}</p>
      ) : commits.data === null ? (
        <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
          <T>Loading commits…</T>
        </p>
      ) : commits.data.truncated ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          <T>Older commits are not shown.</T>
        </p>
      ) : null}
    </div>
  );
}

function RefChip(props: { readonly name: string }) {
  return (
    <span className="max-w-24 min-w-0 shrink truncate rounded-sm border border-border px-1 font-mono text-2xs text-muted-foreground">
      {props.name}
    </span>
  );
}

type Edge = { readonly from: number; readonly to: number };

function GraphCell(props: {
  readonly width: number;
  readonly lane: number;
  readonly hollow?: boolean;
  readonly above: ReadonlyArray<Edge>;
  readonly below: ReadonlyArray<Edge>;
}) {
  const x = (lane: number) => lane * LANE_WIDTH + LANE_WIDTH / 2;
  const mid = ROW_HEIGHT / 2;
  // A lane that changes column bends in an S, so two lanes never cross at a sharp corner.
  const curve = (x1: number, y1: number, x2: number, y2: number) =>
    x1 === x2
      ? `M${x1} ${y1}V${y2}`
      : `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;
  return (
    <svg
      aria-hidden
      width={props.width}
      height={ROW_HEIGHT}
      viewBox={`0 0 ${props.width} ${ROW_HEIGHT}`}
      className="shrink-0 self-stretch overflow-visible"
      fill="none"
      strokeWidth={1.5}
    >
      {props.above.map((edge) => (
        <path
          key={`a${edge.from}-${edge.to}`}
          d={curve(x(edge.from), 0, x(edge.to), mid)}
          className={laneColor(edge.from)}
          stroke="currentColor"
        />
      ))}
      {props.below.map((edge) => (
        <path
          key={`b${edge.from}-${edge.to}`}
          d={curve(x(edge.from), mid, x(edge.to), ROW_HEIGHT)}
          className={laneColor(edge.to)}
          stroke="currentColor"
        />
      ))}
      <circle
        cx={x(props.lane)}
        cy={mid}
        r={3.5}
        className={cn(laneColor(props.lane), props.hollow ? "fill-background" : "fill-current")}
        stroke="currentColor"
      />
    </svg>
  );
}
