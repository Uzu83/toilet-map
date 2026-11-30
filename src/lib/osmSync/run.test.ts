import { describe, expect, it } from "vitest";
import type { OsmToiletNode } from "@/lib/osm";
import { INITIAL_CURSOR, type OsmSyncCursor } from "@/lib/osmSync/cursor";
import type { ExistingToilet, OsmSyncOp } from "@/lib/osmSync/policy";
import { applyOps, lookupExisting, SyncDeadlineError, type OsmSyncDb } from "@/lib/osmSync/db";
import { runOsmSyncChunk, type ApplyCounts } from "@/lib/osmSync/run";

function node(osmId: number, overrides: Partial<OsmToiletNode> = {}): OsmToiletNode {
  return {
    osmId,
    lat: 33.59,
    lng: 130.4,
    name: `toilet-${osmId}`,
    hasWashlet: true,
    hasPaper: null,
    hasSoap: null,
    hasDiaperTable: null,
    isUniversal: null,
    openingHours: null,
    source: "osm",
    inferredAccess: null,
    ...overrides,
  };
}

function existingUser(osmId: number): ExistingToilet {
  return {
    osmId,
    source: "user",
    name: "利用者のトイレ",
    lat: 33.59,
    lng: 130.4,
    hasWashlet: true,
    hasPaper: true,
    hasSoap: null,
    hasDiaperTable: null,
    isUniversal: null,
    inferredAccess: "ask",
    openingHours: null,
    protected: ["name"],
  };
}

const ZERO: ApplyCounts = {
  inserted: 0,
  updated: 0,
  skippedUser: 0,
  skippedProtected: 0,
  unchanged: 0,
  skippedInvalid: 0,
};

describe("runOsmSyncChunk", () => {
  it("予算内の成功分だけ県を進め、user 行は apply に渡さない", async () => {
    const applied: OsmSyncOp[] = [];
    let clock = 0;
    const result = await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 2,
      budgetMs: 60_000,
      gapMs: 0,
      now: () => clock,
      sleep: async () => {},
      fetchToilets: async ({ code }) => {
        clock += 1000;
        return code === "JP-01"
          ? [node(1), node(2, { hasWashlet: null, name: null })]
          : [node(3)];
      },
      lookup: async (ids) => (ids.includes(2) ? [existingUser(2)] : []),
      apply: async (ops) => {
        applied.push(...ops);
        return { ...ZERO, inserted: ops.length };
      },
    });

    expect(result.status).toBe("ok");
    expect(result.queries).toBe(2);
    expect(result.prefectureCodes).toEqual(["JP-01", "JP-02"]);
    expect(result.cursor.prefectureIndex).toBe(2);
    expect(result.skippedUser).toBe(1);
    expect(applied.map((op) => op.osm_id)).toEqual([1, 3]);
    expect(applied.some((op) => op.op === "update" && "has_washlet" in op.set && op.set.has_washlet == null)).toBe(
      false,
    );
    const userTouched = applied.some((op) => op.osm_id === 2);
    expect(userTouched).toBe(false);
  });

  it("失敗はバックオフして再試行し、成功したらその県を進める", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 1,
      maxAttempts: 3,
      budgetMs: 60_000,
      attemptTimeoutMs: 1000,
      now: () => 0,
      sleep: async (ms) => {
        delays.push(ms);
      },
      fetchToilets: async () => {
        calls += 1;
        if (calls < 3) throw new Error("Overpass timeout");
        return [node(9)];
      },
      lookup: async () => [],
      apply: async () => ({ ...ZERO, inserted: 1 }),
    });

    expect(calls).toBe(3);
    expect(delays).toEqual([500, 1000]);
    expect(result.status).toBe("ok");
    expect(result.cursor.prefectureIndex).toBe(1);
    expect(result.error).toBeNull();
  });

  it("サーバーがクエリの時間切れを返すと同じ県を分割したカーソルを返す", async () => {
    const result = await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 1,
      maxAttempts: 1,
      budgetMs: 60_000,
      fetchToilets: async () => {
        throw new Error("mirror -> runtime error: Query timed out in \"query\" at line 5 after 9 seconds.");
      },
      lookup: async () => [],
      apply: async () => ZERO,
    });

    expect(result.status).toBe("error");
    expect(result.cursor.prefectureIndex).toBe(0);
    expect(result.cursor.tiles).toHaveLength(4);
    expect(result.cursor.consecutiveFailures).toBe(0);
  });

  it("429 は分割せず、失敗回数だけ増やす", async () => {
    const result = await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 4,
      maxAttempts: 1,
      budgetMs: 60_000,
      fetchToilets: async () => {
        throw new Error("429 Too Many Requests");
      },
      lookup: async () => [],
      apply: async () => ZERO,
    });

    expect(result.cursor.tiles).toBeNull();
    expect(result.cursor.prefectureIndex).toBe(0);
    expect(result.cursor.consecutiveFailures).toBe(1);
    expect(result.queries).toBe(1);
  });

  it("予算が次のクエリに足りなければ、成功した分で止まる", async () => {
    let clock = 0;
    const codes: string[] = [];
    const result = await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 4,
      budgetMs: 5_000,
      attemptTimeoutMs: 4_000,
      gapMs: 0,
      now: () => clock,
      sleep: async () => {},
      fetchToilets: async ({ code }) => {
        codes.push(code);
        clock += 3_000;
        return [];
      },
      lookup: async () => [],
      apply: async () => ZERO,
    });

    expect(codes).toEqual(["JP-01"]);
    expect(result.queries).toBe(1);
    expect(result.status).toBe("ok");
    expect(result.cursor.prefectureIndex).toBe(1);
  });

  it("apply に delete を渡さない", async () => {
    const ops: OsmSyncOp[] = [];
    await runOsmSyncChunk({
      cursor: { ...INITIAL_CURSOR } satisfies OsmSyncCursor,
      maxQueries: 1,
      budgetMs: 60_000,
      gapMs: 0,
      fetchToilets: async () => [node(4, { hasWashlet: null })],
      lookup: async () => [],
      apply: async (part) => {
        ops.push(...part);
        return { ...ZERO, inserted: part.length };
      },
    });
    expect(ops.every((op) => op.op === "insert" || op.op === "update")).toBe(true);
    expect(JSON.stringify(ops)).not.toContain('"op":"delete"');
  });

  describe("DB 処理中の締め切り", () => {
    const applyRow = {
      inserted: 200,
      updated: 0,
      skipped_user: 0,
      skipped_protected: 0,
      unchanged: 0,
      skipped_invalid: 0,
    };

    // RPC 1 回ごとに時計が進む DB。apply 1 バッチ 1 秒、lookup 1 バッチ 1 秒。
    function slowDb(clock: { now: number }, stepMs: number) {
      const calls: string[] = [];
      const db: OsmSyncDb = {
        rpc: async (fn) => {
          calls.push(fn);
          clock.now += stepMs;
          if (fn === "osm_sync_lookup") return { data: [], error: null };
          return { data: applyRow, error: null };
        },
      };
      return { db, calls };
    }

    const manyNodes = (n: number) => Array.from({ length: n }, (_, i) => node(1000 + i));

    it("apply の途中で締め切りに達したら次のバッチを始めず、カーソルは同じ県に残して保存できる", async () => {
      const clock = { now: 0 };
      const { db, calls } = slowDb(clock, 1_000);
      // 予算 10 秒。fetch に 2 秒、lookup に 2 秒（2 バッチ）、apply は 200 件 × 10 バッチ（各 1 秒）のうち途中まで。
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        maxQueries: 4,
        budgetMs: 10_000,
        attemptTimeoutMs: 1_000,
        gapMs: 0,
        now: () => clock.now,
        sleep: async () => {},
        fetchToilets: async () => {
          clock.now += 2_000;
          return manyNodes(2_000);
        },
        lookup: (ids, control) => lookupExisting(db, ids, control),
        apply: (ops, control) => applyOps(db, ops, control),
      });

      // 10 秒を超えて RPC を始めない（締め切りは now < 10_000）。
      expect(clock.now).toBeLessThanOrEqual(10_000);
      expect(calls.filter((fn) => fn === "osm_sync_apply").length).toBeLessThan(10);
      // 書けた分は数え、カーソルは進めない（次回は同じ県から。書き込み済みは unchanged になる）。
      expect(result.inserted).toBeGreaterThan(0);
      expect(result.inserted).toBe(calls.filter((fn) => fn === "osm_sync_apply").length * 200);
      expect(result.cursor.prefectureIndex).toBe(0);
      expect(result.cursor.tiles).toBeNull();
      expect(result.cursor.consecutiveFailures).toBe(0);
      expect(result.status).toBe("partial");
      expect(result.error).toMatch(/time budget/);
      expect(result.queries).toBe(1);
    });

    it("lookup の途中で締め切りに達したら apply へ進まない", async () => {
      const clock = { now: 0 };
      const { db, calls } = slowDb(clock, 3_000);
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        maxQueries: 4,
        budgetMs: 8_000,
        attemptTimeoutMs: 1_000,
        gapMs: 0,
        now: () => clock.now,
        sleep: async () => {},
        fetchToilets: async () => {
          clock.now += 1_000;
          // lookup は 1000 件ごとの 3 バッチ。
          return manyNodes(3_000);
        },
        lookup: (ids, control) => lookupExisting(db, ids, control),
        apply: (ops, control) => applyOps(db, ops, control),
      });

      expect(calls).toEqual(["osm_sync_lookup", "osm_sync_lookup", "osm_sync_lookup"].slice(0, calls.length));
      expect(calls.includes("osm_sync_apply")).toBe(false);
      expect(result.cursor.prefectureIndex).toBe(0);
      expect(result.error).toMatch(/time budget/);
      // 何も書けず他に成功も無いので、同じ地点で詰まらないよう失敗 1 回に数える。
      expect(result.cursor.consecutiveFailures).toBe(1);
      expect(result.status).toBe("error");
    });

    it("先に成功した県があれば、締め切り停止は失敗に数えずその県のカーソルを保つ", async () => {
      const clock = { now: 0 };
      let fetches = 0;
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        maxQueries: 4,
        budgetMs: 10_000,
        attemptTimeoutMs: 1_000,
        gapMs: 0,
        now: () => clock.now,
        sleep: async () => {},
        fetchToilets: async () => {
          fetches += 1;
          clock.now += 1_000;
          return [node(fetches)];
        },
        lookup: async () => [],
        apply: async (ops) => {
          // 2 件目の県で締め切りを超える。
          if (fetches === 2) {
            clock.now += 20_000;
            throw new SyncDeadlineError("apply", { ...ZERO });
          }
          return { ...ZERO, inserted: ops.length };
        },
      });

      expect(result.cursor.prefectureIndex).toBe(1);
      expect(result.cursor.consecutiveFailures).toBe(0);
      expect(result.status).toBe("partial");
      expect(result.prefectureCodes).toEqual(["JP-01", "JP-02"]);
    });

    it("締め切り前なら hasTime は真で、従来どおり最後まで書く", async () => {
      const clock = { now: 0 };
      const { db, calls } = slowDb(clock, 10);
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        maxQueries: 1,
        budgetMs: 45_000,
        now: () => clock.now,
        sleep: async () => {},
        fetchToilets: async () => manyNodes(1_000),
        lookup: (ids, control) => lookupExisting(db, ids, control),
        apply: (ops, control) => applyOps(db, ops, control),
      });
      expect(calls.filter((fn) => fn === "osm_sync_apply")).toHaveLength(5);
      expect(result.status).toBe("ok");
      expect(result.cursor.prefectureIndex).toBe(1);
    });
  });

  it("再試行ごとに attempt を渡す（別のミラーから始めるため）", async () => {
    const attempts: number[] = [];
    await runOsmSyncChunk({
      cursor: INITIAL_CURSOR,
      maxQueries: 1,
      maxAttempts: 3,
      budgetMs: 60_000,
      attemptTimeoutMs: 1_000,
      now: () => 0,
      sleep: async () => {},
      fetchToilets: async ({ attempt }) => {
        attempts.push(attempt);
        throw new Error("mirror -> timeout");
      },
      lookup: async () => [],
      apply: async () => ZERO,
    });
    expect(attempts).toEqual([0, 1, 2]);
  });

  describe("本番の失敗（#68）の再現と既定値での予算配分", () => {
    // 既定値（予算 45 秒、4 クエリ、1 回 15 秒、[timeout:8]、試行 3 回）をそのまま使う。
    it("ミラーが応答しない（クライアント中断）だけなら分割せず、失敗回数を増やして同じ県に留まる", async () => {
      let clock = 0;
      const attempts: number[] = [];
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
        fetchToilets: async ({ attempt, timeoutMs }) => {
          attempts.push(attempt);
          clock += timeoutMs;
          throw new Error("Overpass API 全ミラー失敗: https://mirror.test -> timeout");
        },
        lookup: async () => [],
        apply: async () => ZERO,
      });

      // 14 + 0.5 + 14 + 1 + 14 = 43.5 秒。3 つのミラーすべてに 1 回ずつ届く（Codex 指摘）。
      expect(attempts).toEqual([0, 1, 2]);
      expect(clock).toBeLessThanOrEqual(45_000);
      expect(result.status).toBe("error");
      expect(result.queries).toBe(1);
      expect(result.skippedUnits).toBe(0);
      expect(result.cursor).toEqual({ ...INITIAL_CURSOR, consecutiveFailures: 1 });
    });

    it("取り込めないまま失敗が続くと、4 回目の実行でその県だけ飛ばし、タイルは作らない", async () => {
      let cursor: OsmSyncCursor = INITIAL_CURSOR;
      const history: { index: number; failures: number; tiles: number; skipped: number }[] = [];
      for (let run = 0; run < 5; run += 1) {
        const result = await runOsmSyncChunk({
          cursor,
          maxAttempts: 1,
          sleep: async () => {},
          fetchToilets: async () => {
            throw new Error("Overpass API 全ミラー失敗: https://mirror.test -> 504: Gateway Timeout");
          },
          lookup: async () => [],
          apply: async () => ZERO,
        });
        cursor = result.cursor;
        history.push({
          index: cursor.prefectureIndex,
          failures: cursor.consecutiveFailures,
          tiles: cursor.tiles?.length ?? 0,
          skipped: result.skippedUnits,
        });
      }
      expect(history).toEqual([
        { index: 0, failures: 1, tiles: 0, skipped: 0 },
        { index: 0, failures: 2, tiles: 0, skipped: 0 },
        { index: 0, failures: 3, tiles: 0, skipped: 0 },
        { index: 1, failures: 0, tiles: 0, skipped: 1 },
        { index: 1, failures: 1, tiles: 0, skipped: 0 },
      ]);
    });

    it("県全体がクエリの時間切れなら再試行せずに分割し、残りの枠でタイルを取って 4 クエリを使い切る", async () => {
      let clock = 0;
      const calls: { bbox: unknown; attempt: number; timeoutSec: number }[] = [];
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
        fetchToilets: async ({ bbox, attempt, timeoutSec }) => {
          calls.push({ bbox, attempt, timeoutSec });
          if (!bbox) {
            // 実測: [timeout:8] の北海道全体は約 10 秒で remark の時間切れが返る。
            clock += 10_000;
            throw new Error('Overpass API 全ミラー失敗: https://a.test -> runtime error: Query timed out in "query" at line 5 after 9 seconds.');
          }
          // 実測: 北海道の 4 分割タイルは 2〜6 秒。
          clock += 6_000;
          return [node(1_000 + calls.length)];
        },
        lookup: async () => [],
        apply: async (ops) => ({ ...ZERO, inserted: ops.length }),
      });

      expect(calls.map((call) => call.attempt)).toEqual([0, 0, 0, 0]);
      expect(calls[0]?.bbox).toBeNull();
      expect(calls.slice(1).every((call) => Array.isArray(call.bbox))).toBe(true);
      expect(calls.every((call) => call.timeoutSec === 8)).toBe(true);
      expect(result.queries).toBe(4);
      expect(result.inserted).toBe(3);
      expect(result.status).toBe("partial");
      expect(result.cursor.prefectureIndex).toBe(0);
      expect(result.cursor.tiles).toHaveLength(1);
      expect(clock).toBeLessThanOrEqual(45_000);
    });

    it("小さい県が数秒で返るなら 4 県を 1 回で進める", async () => {
      let clock = 0;
      const result = await runOsmSyncChunk({
        cursor: INITIAL_CURSOR,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
        fetchToilets: async () => {
          // 実測: 鳥取の県全体は約 3 秒。
          clock += 3_500;
          return [];
        },
        lookup: async () => [],
        apply: async () => ZERO,
      });
      expect(result.queries).toBe(4);
      expect(result.status).toBe("ok");
      expect(result.cursor.prefectureIndex).toBe(4);
    });
  });
});
