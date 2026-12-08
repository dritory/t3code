import {
  normalizeLineBreaks,
  parseDiffFromFile,
  type CodeViewItem,
  type FileDiffMetadata,
} from "@pierre/diffs";
import type {
  Editor,
  EditorChangeEvent,
  EditorFactory,
  EditorType,
  FileDiffEditCompleteEvent,
  FileEditCompleteEvent,
} from "@pierre/diffs/edit";
import type { CodeViewHandle } from "@pierre/diffs/react";
import { Fragment, useEffect, useRef, useState, type MouseEvent } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { fnv1a32 } from "~/lib/diffRendering";
import { isEditableFocused } from "~/lib/editableFocus";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";

import { FileSaveConflictBanner } from "../files/FileSaveConflictBanner";
import {
  changeFileSaveSession,
  useFileSaveSession,
  type FilePendingListener,
  type FileSaveTarget,
} from "../files/fileSaveSessions";
import {
  getProjectFileQueryAtom,
  getUnsavedProjectFileDraft,
  setProjectFileQueryData,
} from "../files/projectFilesQueryState";
import { diffEditCaretAt, type DiffEditCaret } from "./diffEditCaret";

export interface DiffViewFile {
  fileDiff: FileDiffMetadata;
  filePath: string;
  fileKey: string;
  fileVersion: number;
  collapsed: boolean;
}

interface EditSession {
  readonly target: FileSaveTarget;
  /** The file as it was shown when editing began; a refreshed diff waits until editing ends. */
  readonly file: DiffViewFile;
  /** Where the file sat, should the diff stop listing it meanwhile. */
  readonly index: number;
}

/** A file this view edited, shown as it was left until the diff reports a newer version. */
interface EditedFile extends EditSession {
  /** The diff's version of the file once the last save had landed; undefined while it is out. */
  readonly savedOver: number | null | undefined;
}

// The editor is most of the library's weight and a diff is read far more often than typed in,
// so it loads with the first edit session.
let editorModule: typeof import("@pierre/diffs/edit") | null = null;
async function loadDiffEditor(): Promise<void> {
  editorModule ??= await import("@pierre/diffs/edit");
}

/** The factory for the diff view's `EditProvider`; sessions start only after the editor loaded. */
export const createDiffEditor: EditorFactory<unknown, undefined> = (
  type,
  options,
  editStateKey,
) => {
  if (editorModule === null) throw new Error("The diff editor has not loaded.");
  return new editorModule.Editor(type, options, editStateKey);
};

const PREPARE_FRAME_LIMIT = 30;

/**
 * Waits until a diff can be edited. The rest of a partial diff reaches its instance a frame or
 * more after the load the library's own wait covers, so that wait is repeated across frames.
 */
async function prepareDiffForEditing(
  instance: () => { prepareForEditing: () => Promise<void> } | undefined,
): Promise<void> {
  for (let frame = 0; frame < PREPARE_FRAME_LIMIT; frame++) {
    const prepared = await instance()
      ?.prepareForEditing()
      .then(
        () => true,
        () => false,
      );
    if (prepared !== false) return;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

function newSideContents(fileDiff: FileDiffMetadata): string {
  return fileDiff.additionLines.join("");
}

function sameText(a: string, b: string): boolean {
  return normalizeLineBreaks(a) === normalizeLineBreaks(b);
}

function withHeldFiles(
  files: DiffViewFile[],
  held: ReadonlyArray<EditSession | null>,
): DiffViewFile[] {
  for (const entry of held) {
    if (entry === null || files.some((file) => file.fileKey === entry.file.fileKey)) continue;
    files.splice(Math.min(entry.index, files.length), 0, entry.file);
  }
  return files;
}

function DiffEditLease({
  target,
  onPendingChange,
}: {
  target: FileSaveTarget;
  onPendingChange: FilePendingListener;
}) {
  useFileSaveSession(target, onPendingChange);
  return null;
}

/**
 * Lets the new side of a diff be typed in. A plain click on a line starts a session once the
 * file on disk matches what the diff shows; it ends when focus or a press lands outside the file.
 * The edited diff then stays on screen until the diff source has caught up with the save.
 */
export function useDiffEditSession<LAnnotation>({
  files,
  editTarget,
  viewer,
  onSaved,
}: {
  files: ReadonlyArray<DiffViewFile>;
  /** Where a file's new side saves to; null leaves that file read-only. */
  editTarget: ((fileDiff: FileDiffMetadata) => FileSaveTarget | null) | undefined;
  viewer: () => CodeViewHandle<LAnnotation, undefined> | null;
  /** A save of an edited file landed, so the diff this view was given is behind. */
  onSaved: (() => void) | undefined;
}) {
  // `ended` is kept for the completion the viewer reports just after a session stops.
  const [{ session, ended }, setEditing] = useState<{
    session: EditSession | null;
    ended: EditSession | null;
  }>({ session: null, ended: null });
  const [edited, setEdited] = useState<ReadonlyMap<string, EditedFile>>(() => new Map());
  const requestRef = useRef<object | null>(null);
  const focusRef = useRef<{ fileKey: string; caret: DiffEditCaret } | null>(null);
  const savedContentsRef = useRef<string | null>(null);
  const afterEndRef = useRef<{ fileKey: string; run: (fileDiff: FileDiffMetadata) => void } | null>(
    null,
  );
  const droppedRef = useRef<string | null>(null);
  const readFile = useAtomQueryRunner(
    (target: FileSaveTarget) =>
      getProjectFileQueryAtom(target.environmentId, target.cwd, target.relativePath),
    { reportFailure: false, refresh: true },
  );

  const sourceVersion = (fileKey: string) =>
    files.find((file) => file.fileKey === fileKey)?.fileVersion ?? null;
  const sessionKey = session?.file.fileKey ?? null;
  const endSession = () => {
    requestRef.current = null;
    focusRef.current = null;
    setEditing((current) =>
      current.session === null ? current : { session: null, ended: current.session },
    );
  };

  if ([...edited.values()].some((entry) => isOutdated(entry, sourceVersion))) {
    setEdited(new Map([...edited].filter(([, entry]) => !isOutdated(entry, sourceVersion))));
  }
  // A collapsed file has no lines to type in.
  if (session !== null && files.some((file) => file.fileKey === sessionKey && file.collapsed)) {
    setEditing({ session: null, ended: session });
  }

  const shownFiles = withHeldFiles(
    files.map((file) => {
      const held = session?.file.fileKey === file.fileKey ? session : edited.get(file.fileKey);
      return held ? { ...held.file, collapsed: file.collapsed } : file;
    }),
    [session, ...edited.values()],
  );

  const renderedFileKey = (path: ReadonlyArray<EventTarget>) =>
    viewer()
      ?.getInstance()
      ?.getRenderedItems()
      .find((item) => path.includes(item.element))?.id;

  const renderedDiff = (fileKey: string) => {
    const item = viewer()
      ?.getInstance()
      ?.getRenderedItems()
      .find((candidate) => candidate.id === fileKey);
    return item?.type === "diff" ? item : undefined;
  };

  const beginEdit = async (fileKey: string, caret: DiffEditCaret) => {
    const index = shownFiles.findIndex((file) => file.fileKey === fileKey);
    const file = shownFiles[index];
    const target = file && !file.collapsed ? (editTarget?.(file.fileDiff) ?? null) : null;
    if (!file || target === null || renderedDiff(fileKey) === undefined) return;
    const request = {};
    requestRef.current = request;
    const [read] = await Promise.all([
      readFile(target),
      loadDiffEditor(),
      // A patch alone cannot be edited; the viewer fills in the rest of both files. An added
      // file has no old side to load, so its diff is rebuilt from the file below.
      file.fileDiff.type === "new"
        ? undefined
        : prepareDiffForEditing(() => renderedDiff(fileKey)?.instance),
    ]);
    if (requestRef.current !== request) return;
    if (read._tag !== "Success" || read.value.exists === false) return;
    if (read.value.truncated || read.value.readOnly === true) return;
    const { environmentId, cwd, relativePath } = target;
    const contents =
      getUnsavedProjectFileDraft(environmentId, cwd, relativePath)?.contents ?? read.value.contents;
    let { fileDiff } = file;
    if (fileDiff.type === "new" && fileDiff.isPartial) {
      fileDiff = parseDiffFromFile(null, {
        name: fileDiff.name,
        contents,
        ...(fileDiff.lang ? { lang: fileDiff.lang } : {}),
      });
    } else if (fileDiff.isPartial || !sameText(newSideContents(fileDiff), contents)) {
      // The diff is behind the file, or shows it decoded differently than a save would write it.
      // Asking for a fresh diff lets the next click start from what is on disk.
      onSaved?.();
      return;
    }
    focusRef.current = { fileKey, caret };
    savedContentsRef.current = null;
    afterEndRef.current = null;
    droppedRef.current = null;
    setEditing({
      session: { target, file: { ...file, fileDiff, collapsed: false }, index },
      ended: null,
    });
  };

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (!editTarget) return;
    const caret = diffEditCaretAt(event.nativeEvent);
    if (caret === null) return;
    const fileKey = renderedFileKey(event.nativeEvent.composedPath());
    if (fileKey === undefined || fileKey === sessionKey) return;
    void beginEdit(fileKey, caret);
  };

  const handleAttach = useStableCallback((editor: Editor<EditorType, LAnnotation, undefined>) => {
    const focus = focusRef.current;
    if (focus === null) return;
    focusRef.current = null;
    // Focus that moved on while the file loaded stays where the user put it.
    if (isEditableFocused()) endSession();
    else editor.focus({ ...focus.caret, preventScroll: true });
  });

  const handleEditChange = (
    event: EditorChangeEvent<EditorType, LAnnotation, undefined>,
    item: CodeViewItem<LAnnotation>,
  ) => {
    if (session === null || item.id !== sessionKey) return;
    const { contents } = event.file;
    // The editor reports one line ending for the whole file, so a file that mixes them has
    // not been edited until its text changes.
    if (
      savedContentsRef.current === null &&
      sameText(contents, newSideContents(session.file.fileDiff))
    ) {
      return;
    }
    if (contents === savedContentsRef.current) return;
    savedContentsRef.current = contents;
    const { environmentId, cwd, relativePath } = session.target;
    setProjectFileQueryData(environmentId, cwd, relativePath, contents);
    changeFileSaveSession(session.target, contents);
  };

  const handleEditComplete = (
    event:
      | FileDiffEditCompleteEvent<LAnnotation, undefined>
      | FileEditCompleteEvent<LAnnotation, undefined>,
    item: CodeViewItem<LAnnotation>,
    nextItem: CodeViewItem<LAnnotation>,
  ) => {
    const afterEnd = afterEndRef.current?.fileKey === item.id ? afterEndRef.current.run : null;
    afterEndRef.current = null;
    const contents = "newFile" in event ? event.newFile?.contents : undefined;
    const dropped = droppedRef.current === item.id;
    if (dropped) droppedRef.current = null;
    if (
      dropped ||
      ended?.file.fileKey !== item.id ||
      item.type !== "diff" ||
      nextItem.type !== "diff" ||
      contents === undefined ||
      sameText(contents, newSideContents(ended.file.fileDiff))
    ) {
      if (item.type === "diff") afterEnd?.(item.fileDiff);
      return "reject" as const;
    }
    const { environmentId, cwd, relativePath } = ended.target;
    const saved = getUnsavedProjectFileDraft(environmentId, cwd, relativePath) === null;
    setEdited((current) =>
      new Map(current).set(item.id, {
        ...ended,
        file: { ...ended.file, fileDiff: nextItem.fileDiff, fileVersion: fnv1a32(contents) },
        savedOver: saved ? sourceVersion(item.id) : undefined,
      }),
    );
    if (saved) onSaved?.();
    afterEnd?.(nextItem.fileDiff);
    return "accept" as const;
  };

  const handlePendingChange = useStableCallback((relativePath: string, pending: boolean) => {
    if (pending) return;
    const landed = (entry: EditedFile) =>
      entry.savedOver === undefined && entry.target.relativePath === relativePath;
    setEdited((current) =>
      [...current.values()].some(landed)
        ? new Map(
            [...current].map(([fileKey, entry]) => [
              fileKey,
              landed(entry) ? { ...entry, savedOver: sourceVersion(fileKey) } : entry,
            ]),
          )
        : current,
    );
    // Saves made while a session is still open are followed by more; the diff waits for the last.
    if ([...edited.values()].some(landed)) onSaved?.();
  });

  // The user chose the file on disk over a draft the server refused, so the diff lets go of it.
  const dropEdit = (fileKey: string) => {
    if (fileKey === sessionKey) {
      droppedRef.current = fileKey;
      endSession();
    }
    setEdited((current) => {
      if (!current.has(fileKey)) return current;
      const next = new Map(current);
      next.delete(fileKey);
      return next;
    });
    onSaved?.();
  };
  // A file whose save is still out keeps a save session, so a refused draft can be settled.
  const leased = [
    ...(session === null ? [] : [{ kind: "session", entry: session }]),
    ...[...edited.values()]
      .filter((entry) => entry.savedOver === undefined && entry.file.fileKey !== sessionKey)
      .map((entry) => ({ kind: "held", entry })),
  ];

  const leaveSession = useStableCallback((event: Event) => {
    const path = event.composedPath();
    const fileKey = renderedFileKey(path);
    const container = viewer()?.getInstance()?.getContainerElement();
    // The viewer's own chrome keeps the session: its scrollbar, its find field, and the root
    // that holds focus while the edited file is scrolled out of view.
    if (fileKey === sessionKey) return;
    if (fileKey === undefined && container !== undefined && path.includes(container)) return;
    endSession();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an edit session ends when focus or a press lands outside its file, which only document-level DOM events report
  useEffect(() => {
    if (sessionKey === null) return;
    document.addEventListener("pointerdown", leaveSession, true);
    document.addEventListener("focusin", leaveSession, true);
    return () => {
      document.removeEventListener("pointerdown", leaveSession, true);
      document.removeEventListener("focusin", leaveSession, true);
    };
  }, [sessionKey, leaveSession]);

  return {
    files: shownFiles,
    editingKey: sessionKey,
    onClick: handleClick,
    /**
     * Ends the session on a file and then hands `run` the diff the file is left with. Returns
     * false, without calling `run`, when the file is not being edited.
     */
    endThen: (fileKey: string, run: (fileDiff: FileDiffMetadata) => void) => {
      if (fileKey !== sessionKey) return false;
      afterEndRef.current = { fileKey, run };
      endSession();
      return true;
    },
    lease: leased.map(({ kind, entry }) => (
      <Fragment key={`${kind}\u0000${entry.target.cwd}\u0000${entry.target.relativePath}`}>
        <DiffEditLease target={entry.target} onPendingChange={handlePendingChange} />
        <FileSaveConflictBanner target={entry.target} onLoad={() => dropEdit(entry.file.fileKey)} />
      </Fragment>
    )),
    viewProps: {
      editorOptions: { onAttach: handleAttach },
      onItemEditChange: handleEditChange,
      onItemEditComplete: handleEditComplete,
    },
  };
}

function isOutdated(entry: EditedFile, sourceVersion: (fileKey: string) => number | null) {
  return entry.savedOver !== undefined && sourceVersion(entry.file.fileKey) !== entry.savedOver;
}
