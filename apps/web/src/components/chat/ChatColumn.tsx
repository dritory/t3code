import { useGT } from "gt-react";
import type { CSSProperties, MouseEventHandler, ReactNode } from "react";

import { usePreviewPanelInlineSize } from "~/hooks/usePreviewPanelInlineSize";
import { RESIZABLE_WIDTH_PROPERTY } from "~/hooks/useResizableWidth";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";

const CHAT_DOCK_WIDTH_STORAGE_KEY = "t3code:chat-dock-width";
const CHAT_DOCK_DEFAULT_WIDTH = 440;

/**
 * The conversation's column in a thread's row. It normally takes the width the row has left;
 * docked (the code layout) it is a column of its own width after the code. Its width follows a
 * resize drag every frame, so that state lives here and a drag never re-renders the thread view.
 */
export function ChatColumn(props: {
  readonly docked: boolean;
  /** The panel is maximized over the row, so the conversation is out of sight and out of reach. */
  readonly maximizedAway: boolean;
  readonly headerHeight: string;
  readonly row: HTMLElement | null;
  /** Width the row keeps for the columns before the code. */
  readonly reservedWidth: number;
  readonly onMouseUp: MouseEventHandler<HTMLDivElement>;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const { width, handlers, observeRow } = usePreviewPanelInlineSize({
    enabled: props.docked,
    container: props.row,
    widthStorageKey: CHAT_DOCK_WIDTH_STORAGE_KEY,
    defaultWidth: CHAT_DOCK_DEFAULT_WIDTH,
    reservedWidth: props.reservedWidth,
  });
  const docked = props.docked && !props.maximizedAway;
  const attachColumn = (column: HTMLDivElement | null) =>
    column !== null && docked ? observeRow(column) : undefined;
  return (
    <div
      ref={attachColumn}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-x-hidden",
        props.maximizedAway
          ? "w-0 flex-none"
          : docked
            ? // After the code in the row, whatever the DOM order: moving the node would reload the panel's frames.
              "relative order-last flex-none border-l border-border"
            : "flex-1",
      )}
      data-chat-column-maximized-away={props.maximizedAway ? "true" : "false"}
      data-chat-column
      data-chat-column-docked={docked ? "true" : undefined}
      style={
        {
          "--chat-header-height": props.headerHeight,
          ...(docked
            ? {
                [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
                width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
              }
            : {}),
        } as CSSProperties
      }
      inert={props.maximizedAway}
      onMouseUp={props.onMouseUp}
    >
      {docked ? (
        <RightPanelResizeHandle handlers={handlers} label={gt`Resize conversation`} />
      ) : null}
      {props.children}
    </div>
  );
}
