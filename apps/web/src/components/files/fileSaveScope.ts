import { isEditableFocused } from "~/lib/editableFocus";
import { isMacPlatform } from "~/lib/utils";

import { isSaveChord } from "../workflows/WorkflowDefinitionEditor.logic";

const FILE_SAVE_SCOPE = "data-file-save-scope";

/** Spread on the element around an editor whose text autosaves to a file. */
export const fileSaveScopeProps = { [FILE_SAVE_SCOPE]: "" };

/** Ctrl/Cmd+S with the caret in an autosaving file editor, where it saves instead of stashing. */
export function isFileSaveKeyDown(event: KeyboardEvent): boolean {
  return (
    isSaveChord(event, isMacPlatform(navigator.platform)) &&
    isEditableFocused(event.target) &&
    event
      .composedPath()
      .some((node) => node instanceof Element && node.hasAttribute(FILE_SAVE_SCOPE))
  );
}
