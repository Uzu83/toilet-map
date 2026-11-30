import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchToiletsInPrefecture, rotatedEndpoints } from "@/lib/osm";

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("rotatedEndpoints", () => {
  it("start 番目を先頭にして循環させる", () => {
    expect(rotatedEndpoints()).toEqual(ENDPOINTS);
    expect(rotatedEndpoints(1)).toEqual([ENDPOINTS[1], ENDPOINTS[2], ENDPOINTS[0]]);
    expect(rotatedEndpoints(2)).toEqual([ENDPOINTS[2], ENDPOINTS[0], ENDPOINTS[1]]);
    expect(rotatedEndpoints(3)).toEqual(ENDPOINTS);
    expect(rotatedEndpoints(-1)).toEqual([ENDPOINTS[2], ENDPOINTS[0], ENDPOINTS[1]]);
    expect(rotatedEndpoints(Number.NaN)).toEqual(ENDPOINTS);
  });
});

describe("fetchToiletsInPrefecture のミラー選択", () => {
  const okBody = { elements: [{ type: "node", id: 5, lat: 35.1, lon: 139.2, tags: { amenity: "toilets" } }] };

  function stubFetch(handler: (url: string, init: RequestInit) => Promise<Response>) {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        urls.push(url);
        return handler(url, init);
      }),
    );
    return urls;
  }

  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  it("startEndpoint を渡すと、そのミラーから試す", async () => {
    const urls = stubFetch(async () => json(okBody));
    await fetchToiletsInPrefecture("JP-13", { startEndpoint: 1 });
    expect(urls).toEqual([ENDPOINTS[1]]);
  });

  it("startEndpoint 省略時は先頭のミラーから試す", async () => {
    const urls = stubFetch(async () => json(okBody));
    await fetchToiletsInPrefecture("JP-13");
    expect(urls).toEqual([ENDPOINTS[0]]);
  });

  it("先頭のミラーが応答せずクライアントが中断した後、再試行は別のミラーに届く", async () => {
    vi.useFakeTimers();
    const urls = stubFetch(async (url, init) => {
      if (url === ENDPOINTS[0]) {
        // 中断されるまで応答しない（ハング）。
        return new Promise<Response>((_, reject) => {
          init.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      }
      return json(okBody);
    });

    const attempt = async (n: number) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 12_000);
      try {
        return await fetchToiletsInPrefecture("JP-13", { signal: ac.signal, startEndpoint: n });
      } finally {
        clearTimeout(timer);
      }
    };

    const first = attempt(0);
    const firstResult = first.then(
      () => "ok",
      (err: Error) => err.message,
    );
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await firstResult).toMatch(/timeout/);
    expect(urls).toEqual([ENDPOINTS[0]]);

    const nodes = await attempt(1);
    expect(nodes).toHaveLength(1);
    expect(urls).toEqual([ENDPOINTS[0], ENDPOINTS[1]]);
  });
});
