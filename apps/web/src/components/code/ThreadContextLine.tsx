import type { EnvironmentMachineKind, ScopedThreadRef, VcsStatusResult } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { FolderGit2Icon, GitBranchIcon } from "lucide-react";

import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useQuietThreadShell } from "~/state/entities";

import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { useThreadDisplayedPullRequest } from "../ThreadStatusIndicators";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/**
 * Where the thread works, under the conversation's title in the code layout: the machine, the
 * branch and the pull request. The thread details card has the rest, a click away.
 */
export function ThreadContextLine(props: {
  readonly threadRef: ScopedThreadRef;
  readonly machine: EnvironmentMachineKind | null;
  readonly machineLabel: string | null;
  readonly branch: string | null;
  /** The thread has its own worktree rather than the project's checkout. */
  readonly worktree: boolean;
  readonly branchPr: VcsStatusResult["pr"];
  readonly onOpenDetails: () => void;
}) {
  const gt = useGT();
  const thread = useQuietThreadShell(props.threadRef);
  const displayed = useThreadDisplayedPullRequest(
    props.threadRef.environmentId,
    thread,
    props.branchPr,
  );
  const openPrLink = useOpenPrLink(props.threadRef);
  const { number, url, status } = displayed;
  const BranchIcon = props.worktree ? FolderGit2Icon : GitBranchIcon;
  return (
    <div
      data-thread-context-line
      className="flex h-7 shrink-0 items-center gap-1 border-b border-border/60 px-(--workspace-gutter-start) text-xs text-muted-foreground"
    >
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            aria-label={gt`Thread details`}
            onClick={props.onOpenDetails}
            className="-mx-1 flex h-6 min-w-0 flex-1 items-center gap-3 rounded-sm px-1 text-left outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
        }
        label={gt`Thread details`}
      >
        {props.machineLabel !== null ? (
          <span className="flex min-w-0 shrink items-center gap-1.5">
            <EnvironmentMachineIcon
              kind={props.machine ?? "server"}
              className="size-3.5 shrink-0"
            />
            <span className="truncate">{props.machineLabel}</span>
          </span>
        ) : null}
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <BranchIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate font-mono">
            {props.branch ?? gt({ context: "the thread has no git branch" })`No branch`}
          </span>
        </span>
      </SharedTooltipTrigger>
      {number !== undefined && url !== undefined ? (
        <SharedTooltipTrigger
          render={
            <button
              type="button"
              aria-label={status?.tooltip ?? `#${number}`}
              onClick={(event) => openPrLink(event, url)}
              className={cn(
                "-mr-1 flex h-6 shrink-0 items-center gap-1 rounded-sm px-1 outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                status?.colorClass,
              )}
            />
          }
          label={status?.tooltip ?? `#${number}`}
        >
          {status ? <status.Icon aria-hidden className="size-3.5 shrink-0" /> : null}
          <span className="tabular-nums">#{number}</span>
          {status ? <span>{status.label}</span> : null}
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
}
