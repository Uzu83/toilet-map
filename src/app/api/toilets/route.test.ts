import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  getServerSupabasePublishable: () => ({ rpc: rpcMock }),
}));

import { GET } from "./route";

function req(bbox: string | null): NextRequest {
  const url = new URL("http://localhost/api/toilets");
  if (bbox !== null) url.searchParams.set("bbox", bbox);
  return new NextRequest(url);
}

afterEach(() => {
  rpcMock.mockReset();
});

describe("GET /api/toilets", () => {
  it("bbox なし → 400", async () => {
    const res = await GET(req(null));
    expect(res.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("bbox 形式不正 → 400", async () => {
    const res = await GET(req("1,2,x"));
    expect(res.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("上限未満なら 1 回の RPC 結果を返す", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ id: "a", lat: 43, lng: 141 }],
      error: null,
    });
    const res = await GET(req("139.3,41.3,145.9,45.6"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { toilets: { id: string }[] };
    expect(body.toilets).toEqual([{ id: "a", lat: 43, lng: 141 }]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][0]).toBe("toilets_in_bbox");
    expect(rpcMock.mock.calls[0][1]).toMatchObject({ result_limit: 1000 });
  });

  it("上限に達したら区画を分割し、範囲内の全件を返す(#72)", async () => {
    // 1000 件を返すと分割される。分割後の 4 区画はそれぞれ少数件。
    rpcMock.mockImplementation((_fn: string, args: { min_lng: number; min_lat: number; max_lng: number; max_lat: number }) => {
      const full = args.min_lng === 139.3 && args.max_lng === 145.9;
      if (full) {
        return {
          data: Array.from({ length: 1000 }, (_, i) => ({ id: `full-${i}` })),
          error: null,
        };
      }
      const tag = `${args.min_lng},${args.min_lat}`;
      return { data: [{ id: `cell-${tag}` }], error: null };
    });
    const res = await GET(req("139.3,41.3,145.9,45.6"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { toilets: { id: string }[] };
    expect(body.toilets).toHaveLength(4);
    expect(new Set(body.toilets.map((t) => t.id)).size).toBe(4);
    expect(rpcMock).toHaveBeenCalledTimes(5);
  });

  it("RPC エラー → 500(生 DB 文言は返さない)", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "column x does not exist" } });
    const res = await GET(req("139.3,41.3,145.9,45.6"));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("internal error");
    expect(JSON.stringify(body)).not.toContain("column x");
  });
});
