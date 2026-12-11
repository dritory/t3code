import {
  AuthFilesystemWriteScope,
  type EnvironmentId,
  type ProjectContentMatch,
} from "@t3tools/contracts";
import { plural, T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, ChevronRightIcon, ReplaceAllIcon, ReplaceIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { projectEnvironment } from "~/state/projects";
import { useProjectContentSearch } from "~/state/queries";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";

import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import { HighlightedSearchLine } from "../search/HighlightedSearchLine";
import { replaceMatches } from "./contentReplace";

/** Highlighting every result row at once stalls the column. */
const VISIBLE_MATCHES = 200;

export interface ContentSearchState {
  readonly query: string;
  readonly replacement: string;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly useRegex: boolean;
}

export const EMPTY_CONTENT_SEARCH: ContentSearchState = {
  query: "",
  replacement: "",
  caseSensitive: false,
  wholeWord: false,
  useRegex: false,
};

const FIELD_CLASS =
  "flex items-center gap-0.5 rounded-md border border-input bg-background pr-1 focus-within:border-ring dark:bg-input/32";
const ROW_ACTION_CLASS =
  "hidden size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-hidden group-focus-within:flex group-hover:flex hover:bg-foreground/12 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

function OptionToggle(props: {
  readonly pressed: boolean;
  readonly label: string;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          aria-label={props.label}
          aria-pressed={props.pressed}
          className={cn(
            "flex h-5 min-w-5 items-center justify-center rounded-sm px-1 font-mono text-2xs outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            props.pressed ? "bg-foreground/15 text-foreground" : "text-muted-foreground",
          )}
          onClick={props.onToggle}
        />
      }
      label={props.label}
      side="bottom"
    >
      {props.children}
    </SharedTooltipTrigger>
  );
}

/** The files column's search view: text search and replace across the thread's folder. */
export function ContentSearch(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  /** Kept by the column, so the search is still there after a look at another view. */
  readonly state: ContentSearchState;
  readonly onChange: (state: ContentSearchState) => void;
  readonly onOpenFile: (relativePath: string, line: number) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const theme = useRenderedAppearance();
  const { state } = props;
  const { replacement, ...searchOptions } = state;
  const search = useProjectContentSearch(
    { environmentId: props.environmentId, cwd: props.cwd, ...searchOptions },
    messages,
  );
  const canWrite = useEnvironmentScope(props.environmentId, AuthFilesystemWriteScope);
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, {
    reportFailure: false,
    refresh: true,
  });
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [replacing, setReplacing] = useState(false);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const groups = new Map<string, ProjectContentMatch[]>();
  for (const match of search.matches.slice(0, VISIBLE_MATCHES)) {
    const group = groups.get(match.path);
    if (group) group.push(match);
    else groups.set(match.path, [match]);
  }
  const fileCount = new Set(search.matches.map((match) => match.path)).size;
  const resultCount = search.matches.length;
  const cut = search.truncated || resultCount > VISIBLE_MATCHES;
  const canReplace = canWrite && !replacing && !search.isPending && search.error === null;

  // Each file is read fresh and written under that read's revision, so an edit made meanwhile wins.
  const replaceIn = async (matches: ReadonlyArray<ProjectContentMatch>) => {
    const byPath = new Map<string, ProjectContentMatch[]>();
    for (const match of matches) {
      const group = byPath.get(match.path);
      if (group) group.push(match);
      else byPath.set(match.path, [match]);
    }
    setReplacing(true);
    setConfirmingAll(false);
    let replaced = 0;
    let files = 0;
    const failed: string[] = [];
    for (const [relativePath, fileMatches] of byPath) {
      const target = { cwd: props.cwd, relativePath };
      const read = await readFile({ environmentId: props.environmentId, input: target });
      if (
        read._tag !== "Success" ||
        read.value.truncated ||
        read.value.readOnly === true ||
        read.value.exists === false
      ) {
        failed.push(relativePath);
        continue;
      }
      const next = replaceMatches(read.value.contents, fileMatches, replacement);
      if (next.replaced === 0) {
        failed.push(relativePath);
        continue;
      }
      const written = await writeFile({
        environmentId: props.environmentId,
        input: {
          ...target,
          contents: next.contents,
          ...(read.value.revision ? { expectedRevision: read.value.revision } : {}),
        },
      });
      if (written._tag !== "Success") {
        failed.push(relativePath);
        continue;
      }
      replaced += next.replaced;
      files += 1;
    }
    setReplacing(false);
    search.refresh();
    if (failed.length > 0) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Some files were not changed`,
          description: gt`${{ count: replaced }} replaced in ${{ files }} ${plural({ files }, { one: "file", other: "files" })}. Left alone, because they changed since the search or cannot be written: ${{ list: failed.join(", ") }}`,
        }),
      );
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1 px-2 pb-2">
        <div className={FIELD_CLASS}>
          <Input
            autoFocus
            unstyled
            size="compact"
            className="min-w-0 flex-1"
            aria-label={gt`Search file contents`}
            placeholder={gt`Search`}
            disabled={!search.canReadFiles && !search.isCheckingAccess}
            value={state.query}
            onValueChange={(query) => props.onChange({ ...state, query })}
          />
          <div className="flex shrink-0 items-center gap-0.5">
            <OptionToggle
              pressed={state.caseSensitive}
              label={gt`Match case`}
              onToggle={() => props.onChange({ ...state, caseSensitive: !state.caseSensitive })}
            >
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- match-case glyph; the label carries the meaning */}
              {"Aa"}
            </OptionToggle>
            <OptionToggle
              pressed={state.wholeWord}
              label={gt`Match whole word`}
              onToggle={() => props.onChange({ ...state, wholeWord: !state.wholeWord })}
            >
              <span className="underline decoration-2 underline-offset-2">ab</span>
            </OptionToggle>
            <OptionToggle
              pressed={state.useRegex}
              label={gt`Use regular expression`}
              onToggle={() => props.onChange({ ...state, useRegex: !state.useRegex })}
            >
              .*
            </OptionToggle>
          </div>
        </div>
        {canWrite ? (
          <div className={FIELD_CLASS}>
            <Input
              unstyled
              size="compact"
              className="min-w-0 flex-1"
              aria-label={gt`Replace with`}
              placeholder={gt`Replace`}
              value={replacement}
              onValueChange={(next) => props.onChange({ ...state, replacement: next })}
            />
            <div className="flex shrink-0 items-center">
              <SharedTooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={gt`Replace all`}
                    disabled={!canReplace || resultCount === 0}
                    className="flex size-5 items-center justify-center rounded-sm text-muted-foreground outline-hidden hover:bg-foreground/12 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40"
                    onClick={() => setConfirmingAll(true)}
                  />
                }
                label={gt`Replace all`}
                side="bottom"
              >
                <ReplaceAllIcon aria-hidden className="size-3.5" />
              </SharedTooltipTrigger>
            </div>
          </div>
        ) : null}
        {confirmingAll ? (
          <div className="flex items-center gap-1.5 pt-0.5">
            <span className="min-w-0 flex-1 text-2xs leading-snug text-muted-foreground">
              {gt`Replace ${{ results: resultCount.toLocaleString() }} ${plural({ resultCount }, { one: "result", other: "results" })} in ${{ files: fileCount.toLocaleString() }} ${plural({ fileCount }, { one: "file", other: "files" })}?`}
            </span>
            <Button size="xs" variant="ghost" onClick={() => setConfirmingAll(false)}>
              <T>Cancel</T>
            </Button>
            <Button size="xs" onClick={() => void replaceIn(search.matches)}>
              <T>Replace</T>
            </Button>
          </div>
        ) : (
          <p className="flex min-h-4 items-center px-0.5 text-2xs text-muted-foreground empty:hidden">
            {search.isPending || replacing ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner size="sm" /> {replacing ? <T>Replacing…</T> : <T>Searching…</T>}
              </span>
            ) : search.invalidRegex ? (
              <span className="text-destructive">
                <T>Invalid regular expression</T>
              </span>
            ) : !search.hasQuery || search.error ? null : resultCount === 0 ? (
              gt`No results found.`
            ) : cut ? (
              gt`${{ results: resultCount.toLocaleString() }}+ results in ${{ files: fileCount.toLocaleString() }} ${plural({ fileCount }, { one: "file", other: "files" })}`
            ) : (
              gt`${{ results: resultCount.toLocaleString() }} ${plural({ resultCount }, { one: "result", other: "results" })} in ${{ files: fileCount.toLocaleString() }} ${plural({ fileCount }, { one: "file", other: "files" })}`
            )}
          </p>
        )}
        {search.error ? (
          <p className="text-xs leading-relaxed text-destructive">{search.error}</p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-2">
        {[...groups].map(([path, matches]) => {
          const slash = path.lastIndexOf("/");
          const name = path.slice(slash + 1);
          const isFolded = folded.has(path);
          const FoldIcon = isFolded ? ChevronRightIcon : ChevronDownIcon;
          return (
            <div key={path} className="flex shrink-0 flex-col">
              <div className="group flex h-7 shrink-0 items-center rounded-md pr-1 hover:bg-foreground/7">
                <button
                  type="button"
                  aria-expanded={!isFolded}
                  className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  onClick={() =>
                    setFolded((current) => {
                      const next = new Set(current);
                      if (!next.delete(path)) next.add(path);
                      return next;
                    })
                  }
                >
                  <FoldIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                  <PierreEntryIcon pathValue={path} kind="file" theme={theme} />
                  <span className="shrink-0 truncate">{name}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {slash === -1 ? "" : path.slice(0, slash)}
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-1.5 text-2xs text-muted-foreground tabular-nums">
                    {matches.length}
                  </span>
                </button>
                {canReplace ? (
                  <SharedTooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label={gt`Replace in ${{ file: name }}`}
                        className={ROW_ACTION_CLASS}
                        onClick={() =>
                          void replaceIn(search.matches.filter((match) => match.path === path))
                        }
                      />
                    }
                    label={gt`Replace in this file`}
                    side="right"
                  >
                    <ReplaceAllIcon aria-hidden className="size-3.5" />
                  </SharedTooltipTrigger>
                ) : null}
              </div>
              {isFolded
                ? null
                : matches.map((match) => {
                    // The column is narrow, so a line shows from its first character on.
                    const indent = match.lineContent.length - match.lineContent.trimStart().length;
                    const shown = {
                      ...match,
                      lineContent: match.lineContent.slice(indent),
                      matchRanges: match.matchRanges.map((range) => ({
                        start: Math.max(0, range.start - indent),
                        end: Math.max(0, range.end - indent),
                      })),
                    };
                    return (
                      <div
                        key={`${match.lineNumber}:${match.matchRanges[0]?.start ?? 0}`}
                        className="group flex h-6 shrink-0 items-center rounded-md pr-1 hover:bg-foreground/7"
                      >
                        <button
                          type="button"
                          className="flex h-6 min-w-0 flex-1 items-center rounded-md pr-1 pl-6 text-left font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          onClick={() => props.onOpenFile(match.path, match.lineNumber)}
                        >
                          <span className="min-w-0 flex-1 truncate whitespace-pre">
                            <HighlightedSearchLine match={shown} path={path} theme={theme} />
                          </span>
                        </button>
                        {canReplace ? (
                          <SharedTooltipTrigger
                            render={
                              <button
                                type="button"
                                aria-label={gt`Replace on line ${{ line: match.lineNumber }}`}
                                className={ROW_ACTION_CLASS}
                                onClick={() => void replaceIn([match])}
                              />
                            }
                            label={gt`Replace`}
                            side="right"
                          >
                            <ReplaceIcon aria-hidden className="size-3.5" />
                          </SharedTooltipTrigger>
                        ) : null}
                      </div>
                    );
                  })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
