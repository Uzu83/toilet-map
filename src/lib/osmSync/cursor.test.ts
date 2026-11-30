import { describe, expect, it } from "vitest";
import { JP_PREFECTURES } from "@/lib/regions";
import { OUTLYING_EXTENTS } from "@/lib/osmSync/extents";
import {
  applyOutcome,
  cursorPrefecture,
  INITIAL_CURSOR,
  parseCursor,
  splitBBox,
  type BBox,
  type OsmSyncCursor,
} from "@/lib/osmSync/cursor";

describe("applyOutcome", () => {
  it("成功すると次の都道府県へ進み、最後の次は先頭に戻る", () => {
    const next = applyOutcome(INITIAL_CURSOR, { type: "success" });
    expect(next.cursor.prefectureIndex).toBe(1);
    expect(next.cursor.tiles).toBeNull();
    expect(cursorPrefecture(next.cursor).code).toBe("JP-02");

    const wrapped = applyOutcome(
      { ...INITIAL_CURSOR, prefectureIndex: JP_PREFECTURES.length - 1 },
      { type: "success" },
    );
    expect(wrapped.cursor.prefectureIndex).toBe(0);
    expect(cursorPrefecture(wrapped.cursor).code).toBe("JP-01");
  });

  it("県全体の時間切れは bbox を 4 分割して同じ県に留まる", () => {
    const outcome = applyOutcome(INITIAL_CURSOR, { type: "timeout" });
    expect(outcome.split).toBe(true);
    expect(outcome.cursor.prefectureIndex).toBe(0);
    expect(outcome.cursor.tiles).toHaveLength(4);
    expect(outcome.cursor.tiles?.[0]?.depth).toBe(1);
    expect(outcome.cursor.consecutiveFailures).toBe(0);
  });

  it("タイルの時間切れはそのタイルだけ掘り、深さ上限ではそのタイルを飛ばす", () => {
    const split = applyOutcome(INITIAL_CURSOR, { type: "timeout" }).cursor;
    const deeper = applyOutcome(split, { type: "timeout" });
    expect(deeper.split).toBe(true);
    expect(deeper.cursor.tiles?.[0]?.depth).toBe(2);
    expect(deeper.cursor.prefectureIndex).toBe(0);

    const skipped = applyOutcome(deeper.cursor, { type: "timeout" });
    expect(skipped.split).toBe(false);
    expect(skipped.skippedUnit).toBe(true);
    expect(skipped.cursor.tiles?.[0]?.depth).toBe(2);
    expect(skipped.cursor.tiles?.length).toBe((deeper.cursor.tiles?.length ?? 0) - 1);
  });

  it("連続失敗は同じ単位に留まり、上限でその単位を飛ばす", () => {
    let cursor: OsmSyncCursor = INITIAL_CURSOR;
    for (let i = 0; i < 3; i += 1) {
      const outcome = applyOutcome(cursor, { type: "failure" });
      expect(outcome.skippedUnit).toBe(false);
      expect(outcome.cursor.prefectureIndex).toBe(0);
      expect(outcome.cursor.consecutiveFailures).toBe(i + 1);
      cursor = outcome.cursor;
    }
    const skipped = applyOutcome(cursor, { type: "failure" });
    expect(skipped.skippedUnit).toBe(true);
    expect(skipped.cursor.prefectureIndex).toBe(1);
    expect(skipped.cursor.consecutiveFailures).toBe(0);
  });

  it("成功したタイルはキューから外し、最後のタイルの次は次の県", () => {
    const split = applyOutcome(INITIAL_CURSOR, { type: "timeout" }).cursor;
    const first = applyOutcome(split, { type: "success" }).cursor;
    expect(first.prefectureIndex).toBe(0);
    expect(first.tiles).toHaveLength(3);

    let cursor = first;
    cursor = applyOutcome(cursor, { type: "success" }).cursor;
    cursor = applyOutcome(cursor, { type: "success" }).cursor;
    cursor = applyOutcome(cursor, { type: "success" }).cursor;
    expect(cursor.prefectureIndex).toBe(1);
    expect(cursor.tiles).toBeNull();
  });
});

describe("parseCursor", () => {
  it("壊れた JSON は先頭からやり直す", () => {
    expect(parseCursor(null).reset).toBe(true);
    expect(parseCursor({ v: 2, prefectureIndex: 3 }).cursor).toEqual(INITIAL_CURSOR);
    expect(parseCursor({ v: 1, prefectureIndex: 99, tiles: null, consecutiveFailures: 0 }).reset).toBe(true);
  });

  it("正しいカーソルはそのまま再開できる", () => {
    const saved = {
      v: 1,
      prefectureIndex: 12,
      tiles: [{ bbox: [35, 139, 36, 140], depth: 1 }],
      consecutiveFailures: 2,
    };
    const parsed = parseCursor(saved);
    expect(parsed.reset).toBe(false);
    expect(parsed.cursor).toEqual(saved);
  });
});

describe("splitBBox", () => {
  it("細すぎる範囲は分割しない", () => {
    expect(splitBBox([35, 139, 35.01, 139.01])).toBeNull();
  });
});

function covers(tiles: { bbox: BBox }[], lat: number, lng: number): boolean {
  return tiles.some(({ bbox: [s, w, n, e] }) => lat >= s && lat <= n && lng >= w && lng <= e);
}

describe("県全体の時間切れで置き換えるタイルの範囲", () => {
  const tokyoIndex = JP_PREFECTURES.findIndex((p) => p.code === "JP-13");
  const tokyo = { ...INITIAL_CURSOR, prefectureIndex: tokyoIndex };

  it("東京都は本土の 4 分割に加えて離島の外枠も含み、離島の代表点が全て覆われる", () => {
    const tiles = applyOutcome(tokyo, { type: "timeout" }).cursor.tiles ?? [];
    expect(tiles.length).toBeGreaterThan(4);
    expect(tiles.every((t) => t.depth === 1)).toBe(true);
    // 本土（都心）
    expect(covers(tiles, 35.68, 139.76)).toBe(true);
    // 伊豆大島・八丈島・青ヶ島・鳥島
    expect(covers(tiles, 34.75, 139.4)).toBe(true);
    expect(covers(tiles, 33.1, 139.79)).toBe(true);
    expect(covers(tiles, 32.46, 139.76)).toBe(true);
    expect(covers(tiles, 30.48, 140.3)).toBe(true);
    // 父島・母島・硫黄島・西之島
    expect(covers(tiles, 27.09, 142.2)).toBe(true);
    expect(covers(tiles, 26.65, 142.15)).toBe(true);
    expect(covers(tiles, 24.78, 141.32)).toBe(true);
    expect(covers(tiles, 27.25, 140.88)).toBe(true);
    // 南鳥島・沖ノ鳥島
    expect(covers(tiles, 24.29, 153.98)).toBe(true);
    expect(covers(tiles, 20.42, 136.08)).toBe(true);
  });

  it("概算 bbox だけだと東京の離島は覆えない（回帰確認）", () => {
    const rough = JP_PREFECTURES[tokyoIndex]!.bbox;
    expect(covers([{ bbox: rough }], 27.09, 142.2)).toBe(false);
    expect(covers([{ bbox: rough }], 33.1, 139.79)).toBe(false);
  });

  it("離島タイルの時間切れは、その外枠だけを深さ 2 に分割し、親が足した離島を重ねて足さない", () => {
    const split = applyOutcome(tokyo, { type: "timeout" }).cursor;
    const islandIndex = split.tiles!.findIndex((t) => t.bbox[0] === 24.0 && t.bbox[1] === 140.5);
    expect(islandIndex).toBeGreaterThan(0);
    const queue = { ...split, tiles: split.tiles!.slice(islandIndex) };
    const next = applyOutcome(queue, { type: "timeout" });
    expect(next.split).toBe(true);
    expect(next.cursor.tiles).toHaveLength(queue.tiles!.length - 1 + 4);
    expect(next.cursor.tiles?.slice(0, 4).every((t) => t.depth === 2)).toBe(true);
  });

  it("石川・福岡・長崎の離島も外枠を持つ。離島の無い県は従来どおり 4 タイル", () => {
    for (const code of ["JP-17", "JP-40", "JP-42"]) {
      const index = JP_PREFECTURES.findIndex((p) => p.code === code);
      const tiles = applyOutcome({ ...INITIAL_CURSOR, prefectureIndex: index }, { type: "timeout" }).cursor.tiles ?? [];
      expect(tiles).toHaveLength(4 + OUTLYING_EXTENTS[code]!.length);
    }
    const osaka = JP_PREFECTURES.findIndex((p) => p.code === "JP-27");
    expect(
      applyOutcome({ ...INITIAL_CURSOR, prefectureIndex: osaka }, { type: "timeout" }).cursor.tiles,
    ).toHaveLength(4);
  });

  it("離島の外枠は有効な bbox で、保存したカーソルを parseCursor が受け付ける", () => {
    const tiles = applyOutcome(tokyo, { type: "timeout" }).cursor;
    const parsed = parseCursor(JSON.parse(JSON.stringify(tiles)));
    expect(parsed.reset).toBe(false);
    expect(parsed.cursor.tiles).toHaveLength(tiles.tiles!.length);
    for (const list of Object.values(OUTLYING_EXTENTS)) {
      for (const [s, w, n, e] of list) {
        expect(s).toBeLessThan(n);
        expect(w).toBeLessThan(e);
      }
    }
  });
});
