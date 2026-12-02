import { describe, expect, it, vi } from "vitest";
import {
  MAP_FETCH_TIMEOUT_MESSAGE,
  fetchMapPending,
  fetchMapToilets,
} from "@/lib/fetchMapToilets";
import type { Toilet } from "@/types/toilet";

const BBOX = "139.3,41.3,145.9,45.6";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("fetchMapToilets", () => {
  it("成功したら toilets を返す", async () => {
    const toilets = [{ id: "t1" }] as Toilet[];
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ toilets }));
    await expect(fetchMapToilets(BBOX, { fetch: fetchMock })).resolves.toEqual(toilets);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("5xx は 1 回リトライして成功すれば返す", async () => {
    const toilets = [{ id: "t2" }] as Toilet[];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "internal error" }, 500))
      .mockResolvedValueOnce(jsonResponse({ toilets }));
    await expect(fetchMapToilets(BBOX, { fetch: fetchMock })).resolves.toEqual(toilets);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("止まったリクエストはタイムアウトし、1 回リトライしたあと timeout で失敗する", async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      return new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("The operation was aborted");
          error.name = "TimeoutError";
          reject(error);
        });
      });
    });
    await expect(fetchMapToilets(BBOX, { fetch: fetchMock, timeoutMs: 20 })).rejects.toThrow(
      MAP_FETCH_TIMEOUT_MESSAGE,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("fetchMapPending", () => {
  it("タイムアウトや失敗では空配列を返し、投げない", async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      return new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("The operation was aborted");
          error.name = "TimeoutError";
          reject(error);
        });
      });
    });
    await expect(fetchMapPending(BBOX, { fetch: fetchMock, timeoutMs: 20 })).resolves.toEqual([]);
  });
});
