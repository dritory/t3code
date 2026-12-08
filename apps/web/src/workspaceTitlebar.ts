// The sidebar trigger floats over the main area's leading header whenever the sidebar is not under
// it: while a left-hand sidebar is collapsed (matching its gap during a drag, before pointer-up
// commits its visibility), and always beside a right-hand one.
export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS =
  "[[data-sidebar-state=collapsed]:not([data-sidebar-drag-state=expanded])_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state=collapsed]_&]:pl-[var(--workspace-titlebar-content-left)] max-md:[[data-sidebar-state=expanded]_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-side=right]_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state]_&]:transition-none!";
