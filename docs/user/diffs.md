# Diffs and workspace files

Inspect changes, browse or edit workspace files, and send line-specific feedback directly to your agent without leaving the thread.

## Code layout

Set **Settings → Appearance → Thread layout** to **Code** (web and desktop, saved per device), or run **Switch to code layout** in the command palette, to put the code first. Every thread then opens with a files column, the diff or an open file in the middle, the conversation beside it, and the thread list on the right.

- The files column has four views, picked with the buttons at its top: **Changes** (the files the branch changed), **Files** (the repository tree), **Search** (text search across the thread's folder, with match case, whole word and regular expression; click a result to open the file at that line; with a replacement typed in, replace one result, one file's results, or all of them, as plain text, and a file that changed since the search is left alone) and **Commits** (the branch's history as a graph, down to where it left its base). Click a commit to read that commit alone, or **Uncommitted changes** for what is not committed yet.
- When the thread can reach other repositories ([multi-repo projects](./multi-repo-projects.md), or repositories inside the thread's folder), **Changes** also lists the files each of them changed, under its name, and clicking one shows that repository in the diff. The count on the button, the totals on **Review** and the arrows cover the thread's own folder only.
- Click a changed file to open the file itself, with a thin mark in the gutter beside every line the branch added (green) or changed (blue), and the lines it removed shown in red where they were. The menu in the file's toolbar switches the marks, the removed lines, the agent's notes, your comments, the comment button and word wrap on or off, each by itself, and holds copy and save. **Review** opens the overview: the agent's brief, then the whole diff. The code column shows one of these at a time and has no tabs for them; a browser, terminal or pull request you open there does get a tab.
- The arrows beside **Changes** step through the places worth reading and skip the rest: each line the agent left a note on, files it asked you to read, contracts and schemas, and code files its brief does not mention. Tests, docs, generated files and files the agent marked as skimmable are passed over, and the tooltip says how many.
- Turn on **Follow the agent** at the end of the code column's top bar and the code column opens each file as the agent edits it during a turn. A dot marks the file it edited last. Turn it off to keep reading where you are.
- Changed files are ordered by what they are: contracts and schemas first, then code, tests and docs. Lockfiles, translation catalogs and snapshots sit in a last group that starts folded.
- After a turn that changed files, the agent hands in a brief: what the change does, the choices and assumptions behind it, where it is unsure, and what it left for you. The brief sits at the top of **Review**, folded to one line unless it holds something left for you or something the agent is unsure of. Notes that need you (left for you, unsure, assumption) also show inside their file at the line they are about. A note that only explains the change is a dot beside the line number, and opens when you select that line or click the note in the brief. A file the agent says to read closely gets an eye mark; one it calls mechanical moves to the folded group. The brief is the agent's own account, so treat it as a claim to check, and note that smaller models sometimes skip it unless asked.
- Click a line on the new side of an **Uncommitted** or **Changes** diff to type in it. Edits save by themselves, and `mod+s` saves at once. A commit's diff stays read-only.
- If the file changed on disk while you were typing (the agent edited it, say), your edit is not saved over it. A banner asks whether to keep your version or load the file.
- **Hide code** (the panel toggle above the conversation, `mod+alt+b`) folds the code away and gives the window to the conversation; **Show code** brings it back. Threads you have not opened yet follow your last choice.
- **Reply** on one of the agent's notes inside a file opens a comment under it with the note quoted, so your next message tells the agent exactly which note you answer. When the lines you select in a file were written by a turn of this thread, the comment box says **Written in:** with the start of the message that began that turn; click it to scroll the conversation there.
- While the thread has something running, the foot of the files column lists it: terminals with a live process and the local servers they started. Click a terminal to open it, or a server to open it in the browser panel.
- The line under the chat title names the folder the thread works in next to its branch, in blue when that folder is the thread's own worktree.
- The terminal opens under the code, at the code column's width. Hide the code and the same terminal, with its output, moves under the conversation.
- Each column folds from its own header: the files column from its leading corner, the code from the end of its top bar, and the thread list from the end of the chat header.
- The line under the conversation's title names the machine, the branch and the pull request. Click it for the full thread details.
- A window too narrow for the columns keeps the chat layout.

## Diff pane

Open the Diff pane in the right panel (web and desktop) and choose a source from the source picker:

- **Turn changes**: Files edited, committed, or conflict-resolved by a specific turn (excludes unrelated files brought in by `git pull`/`merge`/`rebase`).
- **Uncommitted**: Current working-tree changes.
- **Changes**: Full branch comparison against your base branch.
- **Commits**: Inspect up to the newest 100 local commits individually.

In [multi-repo projects](./multi-repo-projects.md), use the repository picker beside the source picker to filter by repository.

- **Find in diff**: Click into a diff and press `mod+f` to search across all loaded files (automatically unfolds matching files; `Enter` / `Shift+Enter` navigates matches).

## Workspace files

Open files from agent file links, the file picker, or the Diff pane to read or edit them beside the conversation (editing over a remote connection requires `filesystem:write`).

- Supports syntax-highlighted code/JSON, rendered and raw views for Markdown, HTML, CSV, and TSV, PDF previews, and ZIP browsing. Large files open automatically when the app and environment run on the same machine. If a remote file exceeds the preview download limit, select **Load anyway**.
- Files outside the workspace open read-only.

## Inline review comments

Select lines in any diff or workspace file to leave a review comment. Comments attach to your composer as inline context chips so you can collect feedback across multiple files and send it to the agent in one message.

## Diff settings

Configure defaults in **Settings → Diffs & pull requests**:

- **Diff layout**: Unified (stacked) or split (side-by-side).
- **Diff colors**: Standard or colorblind-friendly palettes.
- **Hide whitespace changes**: Ignore whitespace-only edits.
- **Default diff file state**: Expanded or collapsed by default.
- **Open pull requests and changes panels proactively**: Automatically open relevant panels when turns finish.
- **Open pull requests in T3 Code**: Open PR and local commit links inside T3 Code instead of an external browser (`Cmd/Ctrl+Click` always opens in your external browser).
