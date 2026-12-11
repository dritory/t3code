export interface GraphCommit {
  readonly sha: string;
  readonly parents: ReadonlyArray<string>;
}

export interface GraphRow {
  /** The lane the commit's dot sits in. */
  readonly lane: number;
  /** Lanes that reach the row from above: `to` is the dot's lane, or the lane's own to pass by. */
  readonly above: ReadonlyArray<{ readonly from: number; readonly to: number }>;
  /** Lanes that leave the row downwards, from the dot or passing by. */
  readonly below: ReadonlyArray<{ readonly from: number; readonly to: number }>;
}

export interface CommitGraph {
  readonly rows: ReadonlyArray<GraphRow>;
  /** What each lane still waits for under the last row: a commit outside the list, or nothing. */
  readonly open: ReadonlyArray<string | null>;
  readonly laneCount: number;
}

/**
 * Lays commits out in lanes, children before parents as `git log --topo-order` lists them.
 * A lane holds the commit it waits for next, so a merge opens a lane and a fork point closes one.
 */
export function layoutCommitGraph(commits: ReadonlyArray<GraphCommit>): CommitGraph {
  const lanes: Array<string | null> = [];
  let laneCount = 1;
  const rows = commits.map((commit): GraphRow => {
    const waiting = lanes.flatMap((sha, index) => (sha === commit.sha ? [index] : []));
    const free = lanes.indexOf(null);
    const lane = waiting[0] ?? (free === -1 ? lanes.length : free);
    const above = lanes.flatMap((sha, index) =>
      sha === null ? [] : [{ from: index, to: sha === commit.sha ? lane : index }],
    );
    for (const index of waiting) lanes[index] = null;
    lanes[lane] = null;
    const below: Array<{ from: number; to: number }> = lanes.flatMap((sha, index) =>
      sha === null ? [] : [{ from: index, to: index }],
    );
    commit.parents.forEach((parent, order) => {
      const existing = lanes.indexOf(parent);
      const nextFree = lanes.indexOf(null);
      const target =
        existing !== -1
          ? existing
          : order === 0
            ? lane
            : nextFree === -1 || nextFree === lane
              ? Math.max(lanes.length, lane + 1)
              : nextFree;
      if (existing === -1) {
        while (lanes.length <= target) lanes.push(null);
        lanes[target] = parent;
      }
      below.push({ from: lane, to: target });
    });
    while (lanes.length > 0 && lanes.at(-1) === null) lanes.pop();
    laneCount = Math.max(laneCount, lane + 1, lanes.length);
    return { lane, above, below };
  });
  return { rows, open: [...lanes], laneCount };
}
