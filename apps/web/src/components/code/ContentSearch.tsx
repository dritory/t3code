import type { EnvironmentId, ProjectContentMatch } from "@t3tools/contracts";
import { plural, T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Input } from "~/components/ui/input";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { Toggle } from "~/components/ui/toggle";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { useProjectContentSearch } from "~/state/queries";

import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import { HighlightedSearchLine } from "../search/HighlightedSearchLine";

/** Highlighting every result row at once stalls the column. */
const VISIBLE_MATCHES = 200;

export interface ContentSearchState {
  readonly query: string;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly useRegex: boolean;
}

export const EMPTY_CONTENT_SEARCH: ContentSearchState = {
  query: "",
  caseSensitive: false,
  wholeWord: false,
  useRegex: false,
};

function OptionToggle(props: {
  readonly pressed: boolean;
  readonly label: string;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <Toggle
          aria-label={props.label}
          pressed={props.pressed}
          size="segmented"
          variant="segmented"
          onPressedChange={props.onToggle}
        />
      }
      label={props.label}
      side="bottom"
    >
      <span className="font-mono">{props.children}</span>
    </SharedTooltipTrigger>
  );
}

/** The files column's search view: text search across the thread's folder, grouped by file. */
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
  const search = useProjectContentSearch(
    { environmentId: props.environmentId, cwd: props.cwd, ...state },
    messages,
  );
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const groups = new Map<string, ProjectContentMatch[]>();
  for (const match of search.matches.slice(0, VISIBLE_MATCHES)) {
    const group = groups.get(match.path);
    if (group) group.push(match);
    else groups.set(match.path, [match]);
  }
  const fileCount = new Set(search.matches.map((match) => match.path)).size;
  const resultCount = search.matches.length;
  const cut = search.truncated || resultCount > VISIBLE_MATCHES;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 px-2 pb-2">
        <Input
          autoFocus
          size="compact"
          type="search"
          aria-label={gt`Search file contents`}
          placeholder={gt`Search`}
          disabled={!search.canReadFiles && !search.isCheckingAccess}
          value={state.query}
          onValueChange={(query) => props.onChange({ ...state, query })}
        />
        <div className="flex items-center gap-2">
          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border bg-muted/30 p-0.5">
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
          <span className="min-w-0 flex-1 truncate text-right text-2xs text-muted-foreground">
            {search.isPending ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner size="sm" /> <T>Searching…</T>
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
          </span>
        </div>
        {search.error ? (
          <p className="text-xs leading-relaxed text-destructive">{search.error}</p>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-2">
        {[...groups].map(([path, matches]) => {
          const slash = path.lastIndexOf("/");
          const isFolded = folded.has(path);
          const FoldIcon = isFolded ? ChevronRightIcon : ChevronDownIcon;
          return (
            <div key={path} className="flex shrink-0 flex-col">
              <button
                type="button"
                aria-expanded={!isFolded}
                className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1 text-left text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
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
                <span className="shrink-0 truncate">{path.slice(slash + 1)}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {slash === -1 ? "" : path.slice(0, slash)}
                </span>
                <span className="shrink-0 rounded-full bg-muted px-1.5 text-2xs text-muted-foreground tabular-nums">
                  {matches.length}
                </span>
              </button>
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
                      <button
                        key={`${match.lineNumber}:${match.matchRanges[0]?.start ?? 0}`}
                        type="button"
                        className="flex h-6 shrink-0 items-center rounded-md pr-2 pl-6 text-left font-mono text-xs outline-hidden hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        onClick={() => props.onOpenFile(match.path, match.lineNumber)}
                      >
                        <span className="min-w-0 flex-1 truncate whitespace-pre">
                          <HighlightedSearchLine match={shown} path={path} theme={theme} />
                        </span>
                      </button>
                    );
                  })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
