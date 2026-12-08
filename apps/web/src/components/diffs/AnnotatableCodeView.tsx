import type {
  AnnotationSide,
  CodeViewDiffItem,
  CodeViewItem,
  DiffLineAnnotation,
  FileDiffMetadata,
  SelectedLineRange,
} from "@pierre/diffs";
import { EditProvider, type CodeViewHandle, type CodeViewProps } from "@pierre/diffs/react";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import { useRef, useState, type ReactNode } from "react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useStableCallback } from "~/hooks/useStableCallback";
import { fnv1a32, resolveFileDiffPath, resolveFileDiffPreviousPath } from "~/lib/diffRendering";
import {
  buildDiffReviewComment,
  restoreDiffReviewCommentRange,
  type ReviewCommentContext,
} from "~/reviewCommentContext";

import { nextFileCommentId } from "../files/fileCommentAnnotations";
import { fileSaveScopeProps } from "../files/fileSaveScope";
import type { FileSaveTarget } from "../files/fileSaveSessions";
import { useFileSaveShortcut } from "../files/useFileSaveShortcut";
import { DiffCommentAnnotation } from "./DiffCommentAnnotation";
import { StyledDiffCodeView, type StyledDiffCodeViewOptions } from "./StyledDiffCodeView";
import { createDiffEditor, useDiffEditSession, type DiffViewFile } from "./useDiffEditSession";

interface DiffCommentAnnotationEntry {
  id: string;
  kind: "draft" | "comment";
  range: SelectedLineRange;
  rangeLabel: string;
  text: string;
}

interface DiffCommentAnnotationGroup {
  entries: DiffCommentAnnotationEntry[];
  imagePath?: string;
}

type DiffCommentLineAnnotation = DiffLineAnnotation<DiffCommentAnnotationGroup>;
export type AnnotatableCodeViewHandle = CodeViewHandle<DiffCommentAnnotationGroup, undefined>;
const EMPTY_REVIEW_COMMENTS: ReadonlyArray<ReviewCommentContext> = [];

function annotationSide(range: SelectedLineRange): AnnotationSide {
  return (range.endSide ?? range.side) === "deletions" ? "deletions" : "additions";
}

function appendAnnotationEntry(
  annotations: ReadonlyArray<DiffCommentLineAnnotation>,
  range: SelectedLineRange,
  entry: DiffCommentAnnotationEntry,
): DiffCommentLineAnnotation[] {
  const side = annotationSide(range);
  const annotationIndex = annotations.findIndex(
    (annotation) => annotation.side === side && annotation.lineNumber === range.end,
  );
  if (annotationIndex < 0) {
    return [
      ...annotations,
      {
        side,
        lineNumber: range.end,
        metadata: { entries: [entry] },
      },
    ];
  }
  return annotations.map((annotation, index) =>
    index === annotationIndex
      ? {
          ...annotation,
          metadata: { entries: [...annotation.metadata.entries, entry] },
        }
      : annotation,
  );
}

interface AnnotatableCodeViewProps {
  environmentId?: EnvironmentId | undefined;
  projectId?: ProjectId | null | undefined;
  codeViewKey: string;
  files: ReadonlyArray<DiffViewFile>;
  pendingFiles: ReadonlyArray<FileDiffMetadata>;
  sectionId: string;
  sectionTitle: string;
  composerDraftTarget: ScopedThreadRef | DraftId;
  options: StyledDiffCodeViewOptions<DiffCommentAnnotationGroup>;
  viewerRef?: (handle: AnnotatableCodeViewHandle | null) => void;
  onScroll?: CodeViewProps<DiffCommentAnnotationGroup, undefined>["onScroll"];
  className?: string;
  renderCodeViewFooter?: () => ReactNode;
  unsafeCSSExtra?: string;
  renderHeaderMetadata?: (fileDiff: FileDiffMetadata) => ReactNode;
  renderHeaderFilenameSuffix: (fileDiff: FileDiffMetadata) => ReactNode;
  renderHeaderPrefix: (
    fileDiff: FileDiffMetadata,
    fileKey: string,
    collapsed: boolean,
  ) => ReactNode;
  onFileCollapsedChange: (fileKey: string, collapsed: boolean) => void;
  /** Git sends no patch for an image, so its row can show the file at this path instead. */
  imagePreviewPath?: (fileDiff: FileDiffMetadata) => string | null;
  renderImagePreview?: (path: string) => ReactNode;
  /**
   * Where typing in a file's new side saves to. Without it, or for a file it answers with
   * null, the diff is read-only.
   */
  editTarget?: (fileDiff: FileDiffMetadata) => FileSaveTarget | null;
  /** An edited file was saved, so `files` is behind the working tree. */
  onFileSaved?: () => void;
}

interface DiffSelectionContext {
  item: CodeViewItem<DiffCommentAnnotationGroup>;
}

export function AnnotatableCodeView({
  environmentId,
  projectId,
  codeViewKey,
  files: sourceFiles,
  pendingFiles,
  sectionId,
  sectionTitle,
  composerDraftTarget,
  options,
  viewerRef,
  onScroll,
  className,
  renderCodeViewFooter,
  unsafeCSSExtra,
  renderHeaderMetadata,
  renderHeaderFilenameSuffix,
  renderHeaderPrefix,
  onFileCollapsedChange,
  imagePreviewPath,
  renderImagePreview,
  editTarget,
  onFileSaved,
}: AnnotatableCodeViewProps) {
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const removeReviewComment = useComposerDraftStore((store) => store.removeReviewComment);
  const reviewComments = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.reviewComments ?? EMPTY_REVIEW_COMMENTS,
  );
  const [selectedLines, setSelectedLines] = useState<{
    id: string;
    range: SelectedLineRange;
  } | null>(null);
  const [draft, setDraft] = useState<{
    fileKey: string;
    filePath: string;
    previousFilePath: string;
    annotation: DiffCommentLineAnnotation;
  } | null>(null);
  const [draftText, setDraftText] = useState("");
  const handleRef = useRef<AnnotatableCodeViewHandle | null>(null);
  const attachViewer = useStableCallback((handle: AnnotatableCodeViewHandle | null) => {
    handleRef.current = handle;
    viewerRef?.(handle);
  });
  const editing = useDiffEditSession<DiffCommentAnnotationGroup>({
    files: sourceFiles,
    editTarget,
    viewer: useStableCallback(() => handleRef.current),
    onSaved: onFileSaved,
  });
  useFileSaveShortcut();
  const { files } = editing;

  const filesByKey = new Map(files.map((file) => [file.fileKey, file]));
  if (
    draft !== null &&
    !filesByKey.has(draft.fileKey) &&
    // Lazy placeholders have provisional change types, so match both paths instead.
    !pendingFiles.some(
      (file) =>
        resolveFileDiffPath(file) === draft.filePath &&
        resolveFileDiffPreviousPath(file) === draft.previousFilePath,
    )
  ) {
    setDraft(null);
    setDraftText("");
    setSelectedLines(null);
  }
  const items: CodeViewDiffItem<DiffCommentAnnotationGroup>[] = files.map(
    ({ fileDiff, filePath, fileKey, fileVersion, collapsed }) => {
      const persisted = reviewComments
        .filter(
          (comment) =>
            comment.sectionId === sectionId &&
            comment.filePath === filePath &&
            (comment.fenceLanguage ?? "diff") === "diff",
        )
        .reduce<DiffCommentLineAnnotation[]>((annotations, comment) => {
          const range = restoreDiffReviewCommentRange(fileDiff, comment);
          if (!range) return annotations;
          return appendAnnotationEntry(annotations, range, {
            id: comment.id,
            kind: "comment",
            range,
            rangeLabel: comment.rangeLabel,
            text: comment.text,
          });
        }, []);
      const imagePath = imagePreviewPath?.(fileDiff) ?? null;
      const annotations = [
        ...persisted,
        ...(draft?.fileKey === fileKey ? [draft.annotation] : []),
        ...(imagePath === null
          ? []
          : [{ side: "additions" as const, lineNumber: 0, metadata: { entries: [], imagePath } }]),
      ];
      return {
        id: fileKey,
        type: "diff",
        fileDiff,
        annotations,
        collapsed,
        ...(editing.editingKey === fileKey ? { edit: true } : {}),
        version: fnv1a32(
          `${fileVersion}:${collapsed ? "1" : "0"}:${editing.editingKey === fileKey ? "1" : "0"}:${imagePath ?? ""}:${annotations
            .flatMap((annotation) =>
              annotation.metadata.entries.map(
                (entry) => `${entry.id}:${entry.rangeLabel}:${entry.text}`,
              ),
            )
            .join(":")}`,
        ),
      };
    },
  );

  const removeEntry = (entryId: string) => {
    setSelectedLines(null);
    if (draft?.annotation.metadata.entries.some((entry) => entry.id === entryId)) {
      setDraft(null);
      setDraftText("");
    } else {
      removeReviewComment(composerDraftTarget, entryId);
    }
  };

  const submitEntry = (entryId: string, text: string) => {
    const entry = draft?.annotation.metadata.entries.find((candidate) => candidate.id === entryId);
    const file = draft ? filesByKey.get(draft.fileKey) : undefined;
    if (!entry || !file) return;
    const comment = buildDiffReviewComment({
      id: entry.id,
      sectionId,
      sectionTitle,
      filePath: file.filePath,
      fileDiff: file.fileDiff,
      range: entry.range,
      text,
    });
    if (comment) addReviewComment(composerDraftTarget, comment);
    setSelectedLines(null);
    setDraft(null);
    setDraftText("");
  };

  const beginCommentOn = (
    fileKey: string,
    fileDiff: FileDiffMetadata,
    range: SelectedLineRange,
  ) => {
    const id = nextFileCommentId();
    const filePath = resolveFileDiffPath(fileDiff);
    const comment = buildDiffReviewComment({
      id,
      sectionId,
      sectionTitle,
      filePath,
      fileDiff,
      range,
      text: "",
    });
    if (!comment) return;
    const selection = comment.selection ?? range;
    setDraftText("");
    setDraft({
      fileKey,
      filePath,
      previousFilePath: resolveFileDiffPreviousPath(fileDiff),
      annotation: {
        side: annotationSide(selection),
        lineNumber: selection.end,
        metadata: {
          entries: [
            { id, kind: "draft", range: selection, rangeLabel: comment.rangeLabel, text: "" },
          ],
        },
      },
    });
  };
  const beginComment = (range: SelectedLineRange | null, context: DiffSelectionContext) => {
    const item = context.item;
    if (!range || item.type !== "diff") return;
    // A comment quotes the lines it is on, so one on a file being typed in waits for the diff
    // that editing leaves behind.
    if (editing.endThen(item.id, (fileDiff) => beginCommentOn(item.id, fileDiff, range))) return;
    beginCommentOn(item.id, item.fileDiff, range);
  };

  return (
    <EditProvider createEditor={createDiffEditor}>
      <div
        className="contents"
        onClick={editing.onClick}
        {...(editTarget ? fileSaveScopeProps : {})}
      >
        {editing.lease}
        <StyledDiffCodeView<DiffCommentAnnotationGroup>
          key={codeViewKey}
          viewerRef={attachViewer}
          {...editing.viewProps}
          {...(onScroll ? { onScroll } : {})}
          {...(className ? { className } : {})}
          {...(unsafeCSSExtra ? { unsafeCSSExtra } : {})}
          {...(renderHeaderMetadata
            ? {
                renderHeaderMetadata: (item: CodeViewItem<DiffCommentAnnotationGroup>) =>
                  item.type === "diff" ? renderHeaderMetadata(item.fileDiff) : null,
              }
            : {})}
          {...(renderCodeViewFooter ? { renderCodeViewFooter } : {})}
          items={items}
          selectedLines={selectedLines}
          onSelectedLinesChange={setSelectedLines}
          options={{
            ...options,
            enableGutterUtility: draft === null,
            enableLineSelection: draft === null,
            onGutterUtilityClick: beginComment,
            onItemCollapsedChange: (_item, nextItem) =>
              onFileCollapsedChange(nextItem.id, nextItem.collapsed === true),
          }}
          renderHeaderFilenameSuffix={(item) =>
            item.type === "diff" ? renderHeaderFilenameSuffix(item.fileDiff) : null
          }
          renderHeaderPrefix={(item) =>
            item.type === "diff"
              ? renderHeaderPrefix(item.fileDiff, item.id, item.collapsed === true)
              : null
          }
          renderAnnotation={(...[annotation]) => {
            if (annotation.metadata.imagePath !== undefined) {
              return renderImagePreview?.(annotation.metadata.imagePath) ?? null;
            }
            const hasDraft = annotation.metadata.entries.some((entry) => entry.kind === "draft");
            return (
              <div
                className={
                  hasDraft ? "py-1" : "divide-y divide-border/30 border-y border-border/30"
                }
              >
                {annotation.metadata.entries.map((entry) => (
                  <DiffCommentAnnotation
                    key={entry.id}
                    environmentId={environmentId}
                    projectId={projectId}
                    ownerKey={JSON.stringify([
                      environmentId,
                      composerDraftTarget,
                      codeViewKey,
                      entry.id,
                    ])}
                    kind={entry.kind}
                    rangeLabel={entry.rangeLabel}
                    text={entry.kind === "draft" ? draftText : entry.text}
                    onTextChange={setDraftText}
                    onCancel={() => removeEntry(entry.id)}
                    onComment={(text) => submitEntry(entry.id, text)}
                    onDelete={() => removeEntry(entry.id)}
                  />
                ))}
              </div>
            );
          }}
        />
      </div>
    </EditProvider>
  );
}
