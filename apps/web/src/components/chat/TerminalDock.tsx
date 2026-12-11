import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

/**
 * One element that holds the thread's terminals and moves between slots. Moving the node keeps
 * the terminals mounted, where rendering them in another place would start their surfaces over.
 */
export function useTerminalDock(): HTMLElement {
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "contents";
    return element;
  });
  return host;
}

export function TerminalDockContent(props: {
  readonly host: HTMLElement;
  readonly children: ReactNode;
}) {
  return createPortal(props.children, props.host);
}

/** A place the terminals can sit; the active slot takes the host from whichever had it. */
export function TerminalDockSlot(props: { readonly host: HTMLElement; readonly active: boolean }) {
  const { host, active } = props;
  const attach = (slot: HTMLDivElement | null) => {
    if (slot !== null && active && host.parentElement !== slot) slot.append(host);
  };
  return <div ref={attach} className="contents" data-terminal-dock-slot />;
}
