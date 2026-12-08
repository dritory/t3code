export interface DiffEditCaret {
  /** One-based line of the new file. */
  readonly lineNumber: number;
  /** Zero-based offset into that line. */
  readonly character: number;
}

function newSideLine(path: ReadonlyArray<EventTarget>): HTMLElement | null {
  for (const node of path) {
    if (!(node instanceof HTMLElement) || node.dataset.line === undefined) continue;
    // A split diff numbers its old column too, and only the new file can be typed in.
    return node.dataset.lineType === "change-deletion" || node.closest("[data-deletions]") !== null
      ? null
      : node;
  }
  return null;
}

function caretRange(root: ShadowRoot): StaticRange | null {
  const selection = document.getSelection();
  if (selection === null || typeof selection.getComposedRanges !== "function") return null;
  try {
    return selection.getComposedRanges({ shadowRoots: [root] })[0] ?? null;
  } catch {
    // Safari before 18.4 takes the roots as arguments and rejects the options form.
    return null;
  }
}

/**
 * Where a plain click put the caret on the new side of a diff, or null when the click was
 * something else: a modified or repeated click, a drag that selected text, or a click on the
 * old side, the line numbers or a comment.
 */
export function diffEditCaretAt(event: MouseEvent): DiffEditCaret | null {
  if (event.button !== 0 || event.detail > 1) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const line = newSideLine(event.composedPath());
  const lineNumber = Number(line?.dataset.line);
  const root = line?.getRootNode();
  if (!line || !Number.isInteger(lineNumber) || !(root instanceof ShadowRoot)) return null;
  const range = caretRange(root);
  if (range === null || !line.contains(range.startContainer)) return { lineNumber, character: 0 };
  if (!range.collapsed) return null;
  const before = document.createRange();
  before.selectNodeContents(line);
  before.setEnd(range.startContainer, range.startOffset);
  return { lineNumber, character: before.toString().replace(/[\r\n]+$/, "").length };
}
