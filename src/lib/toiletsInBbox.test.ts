import { describe, expect, it, vi } from "vitest";
import {
  TOILETS_IN_BBOX_LIMIT,
  canSplitBbox,
  collectToiletsInBbox,
  dedupeById,
  splitBboxIntoQuads,
  type LngLatBbox,
} from "@/lib/toiletsInBbox";

// 北海道エリアページの概算 bbox を API 順(minLng,minLat,maxLng,maxLat)にしたもの。
// regions.ts の JP-01 は [south, west, north, east] = [41.3, 139.3, 45.6, 145.9]。
const HOKKAIDO: LngLatBbox = [139.3, 41.3, 145.9, 45.6];

function row(id: number, lng: number, lat: number) {
  return { id: `t-${id}`, lng, lat };
}

function inBbox(lng: number, lat: number, bbox: LngLatBbox): boolean {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
}

describe("splitBboxIntoQuads / canSplitBbox", () => {
  it("中点で 4 区画に割る", () => {
    const quads = splitBboxIntoQuads([0, 0, 10, 8]);
    expect(quads).toEqual([
      [0, 0, 5, 4],
      [5, 0, 10, 4],
      [0, 4, 5, 8],
      [5, 4, 10, 8],
    ]);
  });

  it("幅や高さが 0 の bbox は分割しない", () => {
    expect(canSplitBbox([130, 33, 130, 34])).toBe(false);
    expect(canSplitBbox([130, 33, 131, 33])).toBe(false);
    expect(canSplitBbox(HOKKAIDO)).toBe(true);
  });
});

describe("dedupeById", () => {
  it("同じ id は先に出てきた行だけ残す", () => {
    expect(dedupeById([row(1, 0, 0), row(2, 1, 1), row(1, 0, 0)])).toEqual([
      row(1, 0, 0),
      row(2, 1, 1),
    ]);
  });
});

describe("collectToiletsInBbox", () => {
  it("上限未満なら 1 回の取得結果をそのまま返す", async () => {
    const query = vi.fn(async () => [row(1, 140, 43), row(2, 141, 44)]);
    const result = await collectToiletsInBbox(query, HOKKAIDO, { limit: 500 });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(HOKKAIDO, 500);
    expect(result).toHaveLength(2);
  });

  it("上限に達したら 4 分割し、範囲内の全件を id 重複なしで返す", async () => {
    // 8 件を 2x2 に均等配置。limit=2 だと全体は分割され、各区画は 2 件ちょうどで再分割しない。
    const midLng = (HOKKAIDO[0] + HOKKAIDO[2]) / 2;
    const midLat = (HOKKAIDO[1] + HOKKAIDO[3]) / 2;
    const all = [
      row(1, HOKKAIDO[0] + 0.1, HOKKAIDO[1] + 0.1),
      row(2, HOKKAIDO[0] + 0.2, HOKKAIDO[1] + 0.2),
      row(3, midLng + 0.1, HOKKAIDO[1] + 0.1),
      row(4, midLng + 0.2, HOKKAIDO[1] + 0.2),
      row(5, HOKKAIDO[0] + 0.1, midLat + 0.1),
      row(6, HOKKAIDO[0] + 0.2, midLat + 0.2),
      row(7, midLng + 0.1, midLat + 0.1),
      row(8, midLng + 0.2, midLat + 0.2),
    ];
    const limit = 2;
    const query = vi.fn(async (bbox: LngLatBbox, cap: number) => {
      expect(cap).toBe(limit);
      return all.filter((r) => inBbox(r.lng, r.lat, bbox)).slice(0, cap);
    });

    const result = await collectToiletsInBbox(query, HOKKAIDO, { limit, maxDepth: 3 });
    expect(query.mock.calls.length).toBeGreaterThan(1);
    expect(result.map((r) => r.id).sort()).toEqual(all.map((r) => r.id).sort());
    expect(result).toHaveLength(all.length);
  });

  it("1 区画がまだ上限なら、その区画だけさらに分割する", async () => {
    // 北東に 5 件、南西に 1 件。limit=3 だと全体→4 分割後、北東だけが再分割される。
    const midLng = (HOKKAIDO[0] + HOKKAIDO[2]) / 2;
    const midLat = (HOKKAIDO[1] + HOKKAIDO[3]) / 2;
    const all = [
      row(1, HOKKAIDO[0] + 0.2, HOKKAIDO[1] + 0.2),
      row(2, midLng + 0.2, midLat + 0.2),
      row(3, HOKKAIDO[2] - 0.2, midLat + 0.2),
      row(4, midLng + 0.2, HOKKAIDO[3] - 0.2),
      row(5, HOKKAIDO[2] - 0.2, HOKKAIDO[3] - 0.2),
      row(6, HOKKAIDO[2] - 0.4, midLat + 0.3),
    ];
    const limit = 3;
    const query = vi.fn(async (bbox: LngLatBbox, cap: number) =>
      all.filter((r) => inBbox(r.lng, r.lat, bbox)).slice(0, cap),
    );

    const result = await collectToiletsInBbox(query, HOKKAIDO, { limit, maxDepth: 3 });
    expect(result).toHaveLength(all.length);
    // 初回 + 4 区画 + 北東の再分割 4 = 9 回
    expect(query).toHaveBeenCalledTimes(9);
  });

  it("maxDepth に達したら、上限に当たっていても分割を止める", async () => {
    const query = vi.fn(async () =>
      Array.from({ length: 4 }, (_, i) => row(i, 140, 43)),
    );
    const result = await collectToiletsInBbox(query, HOKKAIDO, { limit: 4, maxDepth: 0 });
    expect(query).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(4);
  });

  it("分割できない bbox では上限でも再帰しない", async () => {
    const query = vi.fn(async () => [row(1, 130, 33), row(2, 130, 33)]);
    const result = await collectToiletsInBbox(query, [130, 33, 130, 34], { limit: 2 });
    expect(query).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(2);
  });

  it("既定の limit は PostgREST 上限の 1000", async () => {
    const query = vi.fn(async (_bbox: LngLatBbox, limit: number) => {
      expect(limit).toBe(TOILETS_IN_BBOX_LIMIT);
      return [row(1, 140, 43)];
    });
    await collectToiletsInBbox(query, HOKKAIDO);
    expect(query).toHaveBeenCalledWith(HOKKAIDO, 1000);
  });

  it("子の取得が失敗したら、そのエラーをそのまま伝播する", async () => {
    const query = vi.fn(async (bbox: LngLatBbox) => {
      if (bbox === HOKKAIDO) {
        return [row(1, 140, 43), row(2, 141, 44)];
      }
      throw new Error("rpc failed");
    });
    await expect(collectToiletsInBbox(query, HOKKAIDO, { limit: 2 })).rejects.toThrow("rpc failed");
  });
});
