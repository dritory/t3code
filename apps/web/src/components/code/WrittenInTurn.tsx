import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import { turnItemDetailRevision } from "@t3tools/client-runtime/work-log/item-detail";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { T } from "gt-react";

import { InlineButton } from "~/components/ui/button";
import { useClientSettings } from "~/hooks/useSettings";
import { toolCallDiff } from "~/lib/toolCallDiff";
import { revealTimelineMessage } from "~/speech/readAloudHighlight";
import { useQuietThreadVisibleTurnItems } from "~/state/entities";
import { useTurnItemDetail } from "~/state/queries";
import { formatDateTimeTimestamp } from "~/timestampFormat";

import { type FileEdit, patchWritesAnyLine, threadEditsToFile } from "./turnOrigin";

interface WrittenInTurnProps {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly relativePath: string;
  readonly lines: ReadonlyArray<string>;
}

/** Names the turn of the thread whose edit wrote one of `lines`, and goes to it in the chat. */
export function WrittenInTurn(props: WrittenInTurnProps) {
  const items = useQuietThreadVisibleTurnItems(props.threadRef);
  const edits = threadEditsToFile(items, props.threadRef.threadId, props.relativePath, props.cwd);
  const first = edits[0];
  if (first === undefined) return null;
  return (
    <EditCandidate key={first.sourceItemId} {...props} items={items} edits={edits} index={0} />
  );
}

/**
 * Fetches one edit's patch, newest first, and asks the next edit only when this one did not
 * write the lines, so an open box fetches no more patches than it needs.
 */
function EditCandidate(
  props: WrittenInTurnProps & {
    readonly items: ReadonlyArray<ThreadStructureVisibleTurnItem>;
    readonly edits: ReadonlyArray<FileEdit>;
    readonly index: number;
  },
) {
  const edit = props.edits[props.index];
  const detail = useTurnItemDetail(
    edit === undefined
      ? null
      : {
          environmentId: props.threadRef.environmentId,
          threadId: edit.sourceThreadId,
          itemId: edit.sourceItemId,
          revision: turnItemDetailRevision(edit.item),
        },
  );
  if (edit === undefined || (!detail.isSuccess && detail.error === null)) return null;
  const item = detail.data?.item;
  const patch = item?.type === "file_change" ? toolCallDiff(item, props.cwd).patch : undefined;
  if (patch && patchWritesAnyLine(patch, props.relativePath, props.lines)) {
    return <TurnLink threadRef={props.threadRef} items={props.items} edit={edit} />;
  }
  const next = props.edits[props.index + 1];
  return next === undefined ? null : (
    <EditCandidate key={next.sourceItemId} {...props} index={props.index + 1} />
  );
}

function TurnLink(props: {
  readonly threadRef: ScopedThreadRef;
  readonly items: ReadonlyArray<ThreadStructureVisibleTurnItem>;
  readonly edit: FileEdit;
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const runId = props.edit.item.runId;
  const start = props.items.find(
    ({ sourceThreadId, item }) =>
      sourceThreadId === props.threadRef.threadId &&
      item.type === "user_message" &&
      runId !== null &&
      item.runId === runId,
  )?.item;
  const text = start?.type === "user_message" ? start.text.trim().split("\n")[0] : undefined;
  const label =
    text ||
    formatDateTimeTimestamp(
      DateTime.formatIso((start ?? props.edit.item).startedAt ?? props.edit.item.updatedAt),
      timestampFormat,
    );
  return (
    <div className="mb-1.5 flex min-w-0 items-center gap-1 text-3xs text-muted-foreground/70">
      <span className="shrink-0">
        <T>Written in:</T>
      </span>
      <InlineButton
        tone="muted"
        className="min-w-0 shrink"
        disabled={start?.type !== "user_message"}
        onClick={() => {
          if (start?.type !== "user_message") return;
          revealTimelineMessage(`${scopedThreadKey(props.threadRef)}:${start.messageId}`);
        }}
      >
        <span className="truncate">{label}</span>
      </InlineButton>
    </div>
  );
}
