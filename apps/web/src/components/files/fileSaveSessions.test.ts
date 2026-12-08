import { EnvironmentId, ProjectWriteFileConflictError } from "@t3tools/contracts";
import { Cause } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it, vi } from "vite-plus/test";

// What the file's read query last answered. A refresh answers with it again, so a test decides
// when a read catches up with the disk.
const lastRead = vi.hoisted(() => ({ contents: "", revision: "" }));
vi.mock(import("~/state/projects"), async (original) => {
  const actual = await original();
  const { AsyncResult, Atom } = await import("effect/reactivity");
  const read = Atom.make(() =>
    AsyncResult.success({
      relativePath: "file.txt",
      byteLength: lastRead.contents.length,
      truncated: false,
      ...lastRead,
    }),
  ).pipe(Atom.keepAlive);
  return {
    ...actual,
    projectEnvironment: { ...actual.projectEnvironment, readFile: (() => read) as never },
  };
});

import { appAtomRegistry } from "~/rpc/atomRegistry";

import {
  createFileSaveSessions,
  type FileSaveSessionDeps,
  type FileSaveTarget,
} from "./fileSaveSessions";
import {
  clearProjectFileQueryData,
  confirmProjectFileQueryData,
  getProjectFileContents,
  getProjectFileQueryAtom,
  getUnsavedProjectFileDraft,
  markProjectFileConflict,
  resolveProjectFileConflict,
  setProjectFileQueryData,
} from "./projectFilesQueryState";

const target: FileSaveTarget = {
  environmentId: EnvironmentId.make("file-save-sessions"),
  cwd: "/workspace",
  relativePath: "file.txt",
};

function setup() {
  vi.useFakeTimers();
  const state = {
    writable: true,
    unsaved: null as string | null,
    onWritable: [] as Array<() => void>,
  };
  const persist = vi.fn<FileSaveSessionDeps["persist"]>(async () => AsyncResult.success({}));
  const confirm = vi.fn((_target: FileSaveTarget, _contents: string) => true);
  const onPendingChange = vi.fn();
  const dismissFailure = vi.fn();
  const reportFailure = vi.fn<FileSaveSessionDeps["reportFailure"]>(() => dismissFailure);
  const sessions = createFileSaveSessions({
    debounceMs: 500,
    canPersist: () => state.writable,
    subscribeWritable: (_target, onWritable) => {
      state.onWritable.push(onWritable);
      return () => {
        state.onWritable = state.onWritable.filter((listener) => listener !== onWritable);
      };
    },
    persist,
    confirm,
    reportFailure,
    readUnsaved: () =>
      state.unsaved === null
        ? null
        : { contents: state.unsaved, baseRevision: undefined, conflict: false },
    markConflict: vi.fn(),
    resolveConflict: vi.fn(),
  });
  const writes = () => persist.mock.calls.map(([written, contents]) => [written, contents]);
  return {
    state,
    sessions,
    persist,
    confirm,
    reportFailure,
    dismissFailure,
    onPendingChange,
    writes,
    [Symbol.dispose]: () => vi.useRealTimers(),
  };
}

describe("file save sessions", () => {
  it("debounces edits and clears the pending marker once confirmed", async () => {
    using h = setup();
    h.sessions.acquire(target, h.onPendingChange);
    h.sessions.change(target, "a");
    h.sessions.change(target, "ab");
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", true);
    await vi.advanceTimersByTimeAsync(500);
    expect(h.writes()).toEqual([[target, "ab"]]);
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", false);
  });

  it("flushes on the last release and drops edits from retired editors", async () => {
    using h = setup();
    const releaseFirst = h.sessions.acquire(target, h.onPendingChange);
    const releaseSecond = h.sessions.acquire(target, h.onPendingChange);
    h.sessions.change(target, "pending edit");
    releaseFirst();
    expect(h.persist).not.toHaveBeenCalled();
    releaseSecond();
    h.sessions.change(target, "stale editor contents");
    await vi.runAllTimersAsync();
    expect(h.writes()).toEqual([[target, "pending edit"]]);
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", false);
  });

  it("resumes an unsaved draft when a session is created", async () => {
    using h = setup();
    h.state.unsaved = "pending draft";
    h.sessions.acquire(target, h.onPendingChange);
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", true);
    await vi.advanceTimersByTimeAsync(500);
    expect(h.writes()).toEqual([[target, "pending draft"]]);
  });

  it("writes a rejoining surface's edit last, over the released session's queued draft", async () => {
    using h = setup();
    let finishWrite = () => {};
    h.persist.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishWrite = () => resolve(AsyncResult.success({}));
        }),
    );
    const release = h.sessions.acquire(target, h.onPendingChange);
    h.sessions.change(target, "X");
    await vi.advanceTimersByTimeAsync(500);
    h.sessions.change(target, "Y");
    release();
    h.sessions.acquire(target, h.onPendingChange);
    h.sessions.change(target, "Z");
    await vi.advanceTimersByTimeAsync(500);
    finishWrite();
    await vi.runAllTimersAsync();
    expect(h.writes().at(-1)).toEqual([target, "Z"]);
  });

  it("shows one failure at a time and reports again once it is dismissed", async () => {
    using h = setup();
    const failure = AsyncResult.failure<never, string>(Cause.fail("permission denied"));
    h.persist
      .mockResolvedValueOnce(AsyncResult.failure(Cause.interrupt()))
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(failure);
    h.sessions.acquire(target, h.onPendingChange);
    h.sessions.change(target, "a");
    await vi.advanceTimersByTimeAsync(500);
    expect(h.reportFailure).toHaveBeenCalledOnce();
    h.sessions.change(target, "ab");
    await vi.advanceTimersByTimeAsync(500);
    expect(h.reportFailure).toHaveBeenCalledOnce();

    const [, , dismiss] = h.reportFailure.mock.calls[0]!;
    dismiss();
    h.sessions.change(target, "abc");
    await vi.advanceTimersByTimeAsync(500);
    expect(h.reportFailure).toHaveBeenCalledTimes(2);
    expect(h.reportFailure).toHaveBeenLastCalledWith(target, failure, expect.any(Function));
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", true);
  });

  it("keeps edits pending while unwritable and resumes them when access returns", async () => {
    using h = setup();
    h.sessions.acquire(target, h.onPendingChange);
    h.state.writable = false;
    h.sessions.change(target, "pending edit");
    h.state.unsaved = "pending edit";
    await vi.runAllTimersAsync();
    expect(h.persist).not.toHaveBeenCalled();
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", true);

    h.state.writable = true;
    for (const onWritable of h.state.onWritable) onWritable();
    await vi.advanceTimersByTimeAsync(500);
    expect(h.writes()).toEqual([[target, "pending edit"]]);
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", false);
  });
});

/** The real draft store over a fake disk that refuses a stale write the way the server does. */
function setupGuard() {
  vi.useFakeTimers();
  const { environmentId, cwd, relativePath } = target;
  const disk = { contents: "opened", version: 0 };
  const revision = () => `revision-${disk.version}`;
  const read = () => {
    Object.assign(lastRead, { contents: disk.contents, revision: revision() });
    appAtomRegistry.refresh(getProjectFileQueryAtom(environmentId, cwd, relativePath));
  };
  const write = (contents: string) => {
    disk.contents = contents;
    disk.version += 1;
  };
  read();
  let held = Promise.resolve();
  const persist = vi.fn<FileSaveSessionDeps["persist"]>(
    async (_target, contents, expectedRevision) => {
      await held;
      if (expectedRevision !== undefined && expectedRevision !== revision()) {
        return AsyncResult.failure(Cause.fail(new ProjectWriteFileConflictError(target)));
      }
      write(contents);
      return AsyncResult.success({ revision: revision() });
    },
  );
  const reportFailure = vi.fn<FileSaveSessionDeps["reportFailure"]>(() => () => {});
  const onPendingChange = vi.fn();
  const sessions = createFileSaveSessions({
    debounceMs: 500,
    canPersist: () => true,
    subscribeWritable: () => () => {},
    persist,
    confirm: (_target, contents, written) =>
      confirmProjectFileQueryData(environmentId, cwd, relativePath, contents, written),
    reportFailure,
    readUnsaved: () => getUnsavedProjectFileDraft(environmentId, cwd, relativePath),
    markConflict: () => markProjectFileConflict(environmentId, cwd, relativePath),
    resolveConflict: (_target, choice) =>
      resolveProjectFileConflict(environmentId, cwd, relativePath, choice),
  });
  const release = sessions.acquire(target, onPendingChange);
  return {
    disk,
    sessions,
    release,
    persist,
    reportFailure,
    onPendingChange,
    read,
    /** Something other than this editor, such as the agent, rewrites the file. */
    writeElsewhere: write,
    /** Keeps saves on their way to the disk until the returned function runs. */
    holdSaves: () => {
      let finish = () => {};
      held = new Promise((resolve) => {
        finish = resolve;
      });
      return finish;
    },
    /** An edit as a surface makes it, saved once the debounce passes. */
    edit: async (contents: string) => {
      setProjectFileQueryData(environmentId, cwd, relativePath, contents);
      sessions.change(target, contents);
      await vi.advanceTimersByTimeAsync(500);
    },
    shown: () => getProjectFileContents(environmentId, cwd, relativePath),
    [Symbol.dispose]: () => {
      clearProjectFileQueryData(environmentId, cwd, relativePath);
      vi.useRealTimers();
    },
  };
}

describe("file save guard", () => {
  it("stops saving over a file that changed on disk until the user keeps their version", async () => {
    using h = setupGuard();
    // Typing on while a save is out: the next save expects what that one wrote, not what was
    // opened, and no read has answered in between.
    const finishFirst = h.holdSaves();
    await h.edit("first");
    await h.edit("second");
    finishFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.disk.contents).toBe("second");

    h.writeElsewhere("the agent's text");
    await h.edit("third");
    await h.edit("fourth");
    expect(h.disk.contents).toBe("the agent's text");
    expect(h.persist).toHaveBeenCalledTimes(3);
    expect(h.shown()).toBe("fourth");
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", true);
    expect(h.reportFailure).not.toHaveBeenCalled();

    h.sessions.resolveConflict(target, "keep");
    await vi.advanceTimersByTimeAsync(0);
    expect(h.disk.contents).toBe("fourth");
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", false);

    // Keeping a version is one deliberate overwrite, not the end of the guard.
    h.writeElsewhere("the agent's next text");
    await h.edit("fifth");
    expect(h.disk.contents).toBe("the agent's next text");
  });

  it("drops the draft when the user loads the file on disk, and saves later edits to it", async () => {
    using h = setupGuard();
    h.writeElsewhere("the agent's text");
    await h.edit("mine");
    expect(h.disk.contents).toBe("the agent's text");

    h.sessions.resolveConflict(target, "load");
    h.read();
    expect(h.shown()).toBe("the agent's text");
    expect(h.onPendingChange).toHaveBeenLastCalledWith("file.txt", false);
    h.release();
    await vi.runAllTimersAsync();
    expect(h.disk.contents).toBe("the agent's text");

    h.sessions.acquire(target, h.onPendingChange);
    await h.edit("the agent's text, edited");
    expect(h.disk.contents).toBe("the agent's text, edited");
  });
});
