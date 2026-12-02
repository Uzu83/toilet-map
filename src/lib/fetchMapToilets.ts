// 地図の表示範囲向け fetch。タイムアウトが無いと、応答が止まったとき Loading が残る(#72)。
// 既存の 5xx / 失敗時 1 回リトライはそのままに、AbortSignal.timeout だけ足す。

import type { Toilet, ToiletSubmission } from "@/types/toilet";

export const MAP_FETCH_TIMEOUT_MS = 10_000;
export const MAP_FETCH_TIMEOUT_MESSAGE = "timeout";

export type MapFetchInit = {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
};

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = "name" in error ? String(error.name) : "";
  return name === "TimeoutError" || name === "AbortError";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchMapToilets(bbox: string, init: MapFetchInit = {}): Promise<Toilet[]> {
  const doFetch = init.fetch ?? fetch;
  const timeoutMs = init.timeoutMs ?? MAP_FETCH_TIMEOUT_MS;
  const url = `/api/toilets?bbox=${bbox}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await doFetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        if (res.status >= 500 && attempt === 0) {
          await delay(400);
          continue;
        }
        throw new Error(`API ${res.status}`);
      }
      const json = (await res.json()) as { toilets?: Toilet[] };
      return json.toilets ?? [];
    } catch (error) {
      if (attempt === 0) {
        await delay(400);
        continue;
      }
      if (isTimeoutError(error)) {
        throw new Error(MAP_FETCH_TIMEOUT_MESSAGE);
      }
      throw error;
    }
  }
  return [];
}

// pending 申請は本表示を止めない。失敗・タイムアウトは空配列。
export async function fetchMapPending(bbox: string, init: MapFetchInit = {}): Promise<ToiletSubmission[]> {
  const doFetch = init.fetch ?? fetch;
  const timeoutMs = init.timeoutMs ?? MAP_FETCH_TIMEOUT_MS;
  try {
    const res = await doFetch(`/api/submissions?bbox=${bbox}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { submissions?: ToiletSubmission[] };
    return json.submissions ?? [];
  } catch {
    return [];
  }
}
