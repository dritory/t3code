import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { XIcon } from "lucide-react";

import { linkedThreadTitle, type LinkedThreadSurface } from "~/linkedThreadSurface";
import { cn } from "~/lib/utils";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import type { RightPanelSurface, ThreadRightPanelState, ThreadSurface } from "~/rightPanelStore";
import { useQuietThreadShell } from "~/state/entities";

import { LinkedThreadPane } from "./LinkedThreadPane";
import SideThreadPane from "./SideThreadPane";

export type ConversationSurface = ThreadSurface | LinkedThreadSurface;

export function isConversationSurface(surface: RightPanelSurface): surface is ConversationSurface {
  return surface.kind === "thread" || surface.kind === "linked-thread";
}

interface SplitPanelState {
  readonly conversations: readonly ConversationSurface[];
  /** The panel as the code column sees it, without the conversations. */
  readonly code: ThreadRightPanelState;
}

// Keyed by the store's own state object, so each render of one state reads the same arrays.
const splitByState = new WeakMap<ThreadRightPanelState, SplitPanelState>();

export function splitPanelState(state: ThreadRightPanelState): SplitPanelState {
  const known = splitByState.get(state);
  if (known) return known;
  const conversations = state.surfaces.filter(isConversationSurface);
  const split = {
    conversations,
    code:
      conversations.length === 0
        ? state
        : { ...state, surfaces: state.surfaces.filter((s) => !isConversationSurface(s)) },
  };
  splitByState.set(state, split);
  return split;
}

/** What each column last showed, since the panel store names one active surface for both. */
export interface SurfaceTrack {
  readonly key: string | null;
  readonly activeId: string | null;
  readonly codeId: string | null;
  readonly conversationId: string | null;
}

export const EMPTY_SURFACE_TRACK: SurfaceTrack = {
  key: null,
  activeId: null,
  codeId: null,
  conversationId: null,
};

/** Follows the store's active surface: a conversation goes to the chat, anything else to the code. */
export function trackSurface(
  track: SurfaceTrack,
  key: string | null,
  active: RightPanelSurface | null,
): SurfaceTrack {
  const base = track.key === key ? track : { ...EMPTY_SURFACE_TRACK, key };
  const activeId = active?.id ?? null;
  if (base.activeId === activeId) return base;
  if (active === null) return { ...base, activeId };
  return isConversationSurface(active)
    ? { ...base, activeId, conversationId: active.id }
    : { ...base, activeId, codeId: active.id };
}

const TAB_CLASS =
  "relative flex h-full min-w-0 items-center px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground";
const ACTIVE_TAB_CLASS =
  "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground";

/** The chat column's tabs: the thread's own chat, then each side chat, subagent or linked thread. */
export function ConversationTabs(props: {
  readonly environmentId: EnvironmentId;
  readonly surfaces: readonly ConversationSurface[];
  readonly shownId: string | null;
  readonly onShowMain: () => void;
  readonly onShow: (surface: ConversationSurface) => void;
  readonly onClose: (surface: ConversationSurface) => void;
  /** Receives the row's trailing element, where the shown conversation puts its actions. */
  readonly onActionsElement: (element: HTMLElement | null) => void;
}) {
  const gt = useGT();
  const { onActionsElement } = props;
  return (
    <div className="flex h-8 shrink-0 items-stretch border-b border-border pr-1 pl-3">
      <div
        role="tablist"
        aria-label={gt`Conversations`}
        className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={props.shownId === null}
          className={cn(TAB_CLASS, props.shownId === null && ACTIVE_TAB_CLASS)}
          onClick={props.onShowMain}
        >
          {gt`Chat`}
        </button>
        {props.surfaces.map((surface) => (
          <ConversationTab
            key={surface.id}
            environmentId={props.environmentId}
            surface={surface}
            shown={props.shownId === surface.id}
            onShow={() => props.onShow(surface)}
            onClose={() => props.onClose(surface)}
          />
        ))}
      </div>
      <div ref={onActionsElement} className="flex shrink-0 items-center gap-1" />
    </div>
  );
}

function ConversationTab(props: {
  readonly environmentId: EnvironmentId;
  readonly surface: ConversationSurface;
  readonly shown: boolean;
  readonly onShow: () => void;
  readonly onClose: () => void;
}) {
  const { surface } = props;
  const gt = useGT();
  const shell = useQuietThreadShell(
    surface.kind === "thread" ? scopeThreadRef(props.environmentId, surface.threadId) : null,
  );
  const title =
    surface.kind === "linked-thread"
      ? linkedThreadTitle(surface, gt`Thread on ${{ label: surface.label }}`)
      : shell === null
        ? gt`Thread`
        : shell.lineage.sideChat === true
          ? shell.title
          : formatSubagentDisplayTitle(shell.title);
  return (
    <div className="flex min-w-0 max-w-48 items-stretch">
      <button
        type="button"
        role="tab"
        aria-selected={props.shown}
        className={cn(TAB_CLASS, "pr-1", props.shown && ACTIVE_TAB_CLASS)}
        onClick={props.onShow}
        onAuxClick={(event) => {
          if (event.button === 1) props.onClose();
        }}
      >
        <span className="truncate">{title}</span>
      </button>
      <button
        type="button"
        aria-label={gt`Close ${{ title }}`}
        className="flex w-5 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
        onClick={props.onClose}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  );
}

/** The shown conversation, laid over the thread's own chat, which stays mounted underneath. */
export function ConversationPane(props: {
  readonly parentRef: ScopedThreadRef;
  readonly surface: ConversationSurface;
  readonly parentPanel: SideChatParentPanel;
  readonly actionsSlot: HTMLElement | null;
  readonly onClose: () => void;
}) {
  const { surface } = props;
  return (
    <div className="absolute inset-0 z-30 flex min-h-0 flex-col bg-background">
      {surface.kind === "thread" ? (
        <SideThreadPane
          key={surface.id}
          parentRef={props.parentRef}
          surface={surface}
          parentPanel={props.parentPanel}
          actionsSlot={props.actionsSlot}
          onClose={props.onClose}
        />
      ) : (
        <LinkedThreadPane key={surface.id} panelRef={props.parentRef} surface={surface} visible />
      )}
    </div>
  );
}
