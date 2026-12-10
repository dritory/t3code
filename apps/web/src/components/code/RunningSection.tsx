import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { SquareTerminalIcon } from "lucide-react";

import { ThreadServersPanel } from "../chat/ThreadServersPanel";

/**
 * What the thread has running, at the foot of the files column: its terminals with a live
 * process and the local servers they started. It takes no room while nothing runs.
 */
export function RunningSection(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly terminals: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly onOpenTerminal: (terminalId: string) => void;
}) {
  const gt = useGT();
  return (
    <div
      data-code-rail-running
      className="flex max-h-[30%] min-h-0 shrink-0 flex-col overflow-y-auto border-border/60 has-[li]:border-t"
    >
      {props.terminals.length > 0 ? (
        <ul aria-label={gt`Running terminals`} className="m-0 list-none px-1.5 pt-2">
          {props.terminals.map((terminal) => (
            <li key={terminal.id}>
              <button
                type="button"
                className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => props.onOpenTerminal(terminal.id)}
              >
                <SquareTerminalIcon
                  aria-hidden
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate">{terminal.label}</span>
                <span
                  role="img"
                  aria-label={gt`Running`}
                  className="size-1.5 shrink-0 rounded-full bg-success"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ThreadServersPanel environmentId={props.environmentId} threadId={props.threadId} />
    </div>
  );
}
