import { beforeEach, describe, expect, it, vi } from "vitest";

type RpcResult = { data: unknown; error: { message: string } | null };
let rpcResult: RpcResult;
const rpcCalls: string[] = [];

vi.mock("@/lib/supabase/server", () => ({
  getServerSupabasePublishable: () => ({
    rpc(fn: string) {
      rpcCalls.push(fn);
      return Promise.resolve(rpcResult);
    },
  }),
}));

import { GET } from "./route";

beforeEach(() => {
  rpcCalls.length = 0;
});

describe("GET /api/data-updated (#74)", () => {
  it("returns only the JST date from osm_sync_last_success_date", async () => {
    rpcResult = { data: "2026-12-01", error: null };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ date: "2026-12-01" });
    expect(rpcCalls).toEqual(["osm_sync_last_success_date"]);
  });

  it("returns date: null when there is no successful run", async () => {
    rpcResult = { data: null, error: null };
    expect(await (await GET()).json()).toEqual({ date: null });
  });

  it("returns date: null when the RPC is missing or fails (migration not applied)", async () => {
    rpcResult = { data: null, error: { message: "function does not exist" } };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ date: null });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
