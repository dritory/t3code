import { useEffect } from "react";

import { registerCommands } from "~/shortcuts/dispatcher";

import { isFileSaveKeyDown } from "./fileSaveScope";
import { flushFileSaveSessions } from "./fileSaveSessions";

function saveOnKeyDown(event: KeyboardEvent): void {
  // Claimed even on repeat so the browser's save dialog never opens.
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) flushFileSaveSessions();
}

/** While mounted, Ctrl/Cmd+S inside a file save scope writes pending edits at once. */
export function useFileSaveShortcut(): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the capture-phase save shortcut with the command registry while an autosaving editor is mounted
  useEffect(
    () =>
      registerCommands({}, { capture: true, when: isFileSaveKeyDown, onKeyDown: saveOnKeyDown }),
    [],
  );
}
