import { createContext, type ReactNode, use } from "react";
import { createPortal } from "react-dom";

import { cn } from "~/lib/utils";

/** The code column's top bar, while it holds no tabs and so has room for a surface's own header. */
export const CodeTopBarSlotContext = createContext<HTMLElement | null>(null);

export function SurfaceSubheader(props: {
  readonly className: string;
  /** Layout of the header's contents once they sit in the top bar. */
  readonly slotClassName?: string;
  readonly children: ReactNode;
}) {
  const slot = use(CodeTopBarSlotContext);
  if (slot !== null) {
    return createPortal(
      <div
        className={cn(
          "flex h-full min-w-0 flex-1 items-center gap-2 [-webkit-app-region:no-drag]",
          props.slotClassName,
        )}
      >
        {props.children}
      </div>,
      slot,
    );
  }
  return (
    <div className={props.className} data-surface-subheader>
      {props.children}
    </div>
  );
}
