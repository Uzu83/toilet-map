import type { OsmToiletNode } from "@/lib/osm";
import { backoffDelayMs, isOverpassQueryTimeout } from "@/lib/osmSync/backoff";
import {
  OSM_SYNC_ATTEMPT_TIMEOUT_MS,
  OSM_SYNC_BUDGET_MS,
  OSM_SYNC_GAP_MS,
  OSM_SYNC_MAX_ATTEMPTS,
  OSM_SYNC_MAX_QUERIES,
  OSM_SYNC_OVERPASS_TIMEOUT_SEC,
} from "@/lib/osmSync/config";
import {
  applyOutcome,
  cursorPrefecture,
  type BBox,
  type OsmSyncCursor,
} from "@/lib/osmSync/cursor";
import { SyncDeadlineError } from "@/lib/osmSync/db";
import { planOsmSync, type ExistingToilet, type OsmSyncOp, type OsmSyncPlan } from "@/lib/osmSync/policy";
import { sanitizeSyncError } from "@/lib/osmSync/sanitize";

export type SyncRunStatus = "ok" | "partial" | "error";

export type ApplyCounts = {
  inserted: number;
  updated: number;
  skippedUser: number;
  skippedProtected: number;
  unchanged: number;
  skippedInvalid: number;
};

export type ChunkResult = {
  cursor: OsmSyncCursor;
  status: SyncRunStatus;
  queries: number;
  fetched: number;
  inserted: number;
  updated: number;
  skippedUser: number;
  skippedProtected: number;
  unchanged: number;
  skippedInvalid: number;
  skippedUnits: number;
  prefectureCodes: string[];
  error: string | null;
};

export type RunOsmSyncDeps = {
  cursor: OsmSyncCursor;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  budgetMs?: number;
  maxQueries?: number;
  maxAttempts?: number;
  attemptTimeoutMs?: number;
  overpassTimeoutSec?: number;
  gapMs?: number;
  fetchToilets: (input: {
    code: string;
    bbox: BBox | null;
    timeoutSec: number;
    timeoutMs: number;
    // 同じ単位の何回目の試行か（0 始まり）。再試行ごとに別のミラーから始めるために使う。
    attempt: number;
  }) => Promise<OsmToiletNode[]>;
  // control.hasTime は実行の締め切り前かどうか。DB のバッチごとに見て、締め切りを過ぎたら
  // SyncDeadlineError を投げて止める。
  lookup: (osmIds: number[], control: { hasTime: () => boolean }) => Promise<ExistingToilet[]>;
  apply: (ops: OsmSyncOp[], control: { hasTime: () => boolean }) => Promise<ApplyCounts>;
};

const ZERO_APPLY: ApplyCounts = {
  inserted: 0,
  updated: 0,
  skippedUser: 0,
  skippedProtected: 0,
  unchanged: 0,
  skippedInvalid: 0,
};

// 1 回の起動で最大 maxQueries 件の Overpass クエリを処理し、予算を超える前に戻る。
// 成功した県（またはタイル）だけカーソルを進める。失敗はバックオフ後に同じ単位を再試行する。
export async function runOsmSyncChunk(deps: RunOsmSyncDeps): Promise<ChunkResult> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? defaultSleep;
  const budgetMs = deps.budgetMs ?? OSM_SYNC_BUDGET_MS;
  const maxQueries = deps.maxQueries ?? OSM_SYNC_MAX_QUERIES;
  const maxAttempts = deps.maxAttempts ?? OSM_SYNC_MAX_ATTEMPTS;
  const attemptTimeoutMs = deps.attemptTimeoutMs ?? OSM_SYNC_ATTEMPT_TIMEOUT_MS;
  const overpassTimeoutSec = deps.overpassTimeoutSec ?? OSM_SYNC_OVERPASS_TIMEOUT_SEC;
  const gapMs = deps.gapMs ?? OSM_SYNC_GAP_MS;

  let cursor = deps.cursor;
  const started = now();
  let queries = 0;
  let fetched = 0;
  let skippedUnits = 0;
  let anySuccess = false;
  // 締め切りで止まったとき、DB に 1 バッチでも書けたか。成功した県が無くても「進んだ」と数える。
  let anyProgress = false;
  let lastError: string | null = null;
  const counts = { ...ZERO_APPLY };
  const prefectureCodes: string[] = [];

  const remain = () => budgetMs - (now() - started);
  // Overpass だけでなく DB の lookup/apply もこの締め切りを超えて始めない。
  // 超えるとプラットフォーム（60 秒）に殺され、finishSync でカーソルを保存できなくなる。
  const control = { hasTime: () => remain() > 0 };

  while (queries < maxQueries) {
    if (remain() < attemptTimeoutMs + 1_000) break;

    const prefecture = cursorPrefecture(cursor);
    const tile = cursor.tiles?.[0] ?? null;
    let attempt = 0;
    let nodes: OsmToiletNode[] | null = null;
    let timedOut = false;
    let attemptError: string | null = null;

    while (attempt < maxAttempts) {
      const delay = backoffDelayMs(attempt);
      if (remain() < delay + attemptTimeoutMs) break;
      if (delay > 0) await sleep(delay);
      try {
        nodes = await deps.fetchToilets({
          code: prefecture.code,
          bbox: tile?.bbox ?? null,
          timeoutSec: overpassTimeoutSec,
          timeoutMs: attemptTimeoutMs,
          attempt,
        });
        attemptError = null;
        break;
      } catch (err) {
        attemptError = sanitizeSyncError(err);
        timedOut = isOverpassQueryTimeout(attemptError);
        attempt += 1;
        nodes = null;
        // クエリが大きすぎるなら、別のミラーで同じクエリを繰り返しても時間切れになる。
        // 再試行で予算を使わず、すぐ分割して残りのクエリ枠でタイルを取りに行く。
        if (timedOut) break;
      }
    }

    if (!nodes) {
      // 1 回も試せないまま予算が尽きた場合は失敗として数えない（次回そのまま再開）。
      if (!attemptError) break;
      lastError = attemptError;
      queries += 1;
      const outcome = applyOutcome(cursor, { type: timedOut ? "timeout" : "failure" });
      cursor = outcome.cursor;
      if (outcome.skippedUnit) skippedUnits += 1;
      if (outcome.split && queries < maxQueries && remain() >= attemptTimeoutMs + 1_000) {
        continue;
      }
      break;
    }

    queries += 1;
    fetched += nodes.length;
    if (!prefectureCodes.includes(prefecture.code)) prefectureCodes.push(prefecture.code);

    try {
      const ids = uniqueOsmIds(nodes);
      const existing = ids.length > 0 ? await deps.lookup(ids, control) : [];
      const plan = planOsmSync(nodes, existing);
      addPlan(counts, plan);
      if (plan.ops.length > 0) {
        const applied = await deps.apply(plan.ops, control);
        addApply(counts, applied);
      }
    } catch (err) {
      if (err instanceof SyncDeadlineError) {
        // 締め切りによる停止。失敗ではないので、カーソルはこの県/タイルに置いたまま保存する。
        // 書き込み済みの分は次回 unchanged になり、残りだけが書かれる（再開できる）。
        // 何も進まないまま止まったときだけ失敗に数え、同じ地点で永久に詰まるのを防ぐ。
        lastError = sanitizeSyncError(err);
        if (err.partial) {
          addApply(counts, err.partial);
          if (hasWrites(err.partial)) anyProgress = true;
        }
        if (!anySuccess && !anyProgress) {
          const outcome = applyOutcome(cursor, { type: "failure" });
          cursor = outcome.cursor;
          if (outcome.skippedUnit) skippedUnits += 1;
        }
        break;
      }
      lastError = sanitizeSyncError(err);
      const outcome = applyOutcome(cursor, { type: "failure" });
      cursor = outcome.cursor;
      if (outcome.skippedUnit) skippedUnits += 1;
      break;
    }

    anySuccess = true;
    cursor = applyOutcome(cursor, { type: "success" }).cursor;

    if (queries < maxQueries && remain() > gapMs + attemptTimeoutMs) {
      await sleep(gapMs);
    }
  }

  let status: SyncRunStatus;
  if (lastError && (anySuccess || anyProgress)) status = "partial";
  else if (lastError) status = "error";
  else status = "ok";

  return {
    cursor,
    status,
    queries,
    fetched,
    inserted: counts.inserted,
    updated: counts.updated,
    skippedUser: counts.skippedUser,
    skippedProtected: counts.skippedProtected,
    unchanged: counts.unchanged,
    skippedInvalid: counts.skippedInvalid,
    skippedUnits,
    prefectureCodes,
    error: lastError,
  };
}

function uniqueOsmIds(nodes: OsmToiletNode[]): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const node of nodes) {
    if (!Number.isSafeInteger(node.osmId) || node.osmId <= 0 || seen.has(node.osmId)) continue;
    seen.add(node.osmId);
    ids.push(node.osmId);
  }
  return ids;
}

function hasWrites(applied: ApplyCounts): boolean {
  return Object.values(applied).some((n) => n > 0);
}

function addPlan(counts: ApplyCounts, plan: OsmSyncPlan) {
  counts.skippedUser += plan.skippedUser;
  counts.skippedProtected += plan.skippedProtected;
  counts.unchanged += plan.unchanged;
  counts.skippedInvalid += plan.skippedInvalid;
}

function addApply(counts: ApplyCounts, applied: ApplyCounts) {
  counts.inserted += applied.inserted;
  counts.updated += applied.updated;
  counts.skippedUser += applied.skippedUser;
  counts.skippedProtected += applied.skippedProtected;
  counts.unchanged += applied.unchanged;
  counts.skippedInvalid += applied.skippedInvalid;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
