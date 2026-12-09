import { beforeEach, describe, expect, it } from "vitest";
import { useMapStore, withPinned } from "@/store/mapStore";
import type { Toilet } from "@/types/toilet";

// #70 の①: OSM 同期で入った北海道・浜中付近の施設(名前・住所なし)。本番 /api/toilets/[id] と同じ形。
const HAMANAKA: Toilet = {
  id: "ed9425cf-0666-4999-8c8e-fe97dc04d2c3",
  name: null,
  lat: 43.0306545,
  lng: 145.0287259,
  source: "osm",
  has_washlet: null,
  has_diaper_table: null,
  is_universal: false,
  review_count: 0,
  avg_rating: null,
  dominant_access: null,
  inferred_access: null,
  opening_hours: null,
  not_a_toilet_count: 0,
};

const HAKATA: Toilet = { ...HAMANAKA, id: "00000000-0000-4000-8000-000000000001", lat: 33.59, lng: 130.42 };

beforeEach(() => {
  useMapStore.setState({ toilets: [], pinnedToilet: null, selectedId: null, highlightedId: null, notice: null });
});

describe("withPinned", () => {
  it("appends the pinned toilet when missing and never duplicates it", () => {
    expect(withPinned([HAKATA], HAMANAKA)).toEqual([HAKATA, HAMANAKA]);
    expect(withPinned([HAMANAKA], HAMANAKA)).toEqual([HAMANAKA]);
    expect(withPinned([HAKATA], null)).toEqual([HAKATA]);
  });
});

describe("deep-linked toilet pin (#70)", () => {
  it("keeps the deep-linked pin when a stale bbox response (old view) arrives afterwards", () => {
    const s = useMapStore.getState();
    s.pinToilet(HAMANAKA);
    s.select(HAMANAKA.id);
    // 元の表示範囲(博多駅や保存済みビュー)の応答が後から届く
    useMapStore.getState().setToilets([HAKATA]);
    expect(useMapStore.getState().toilets.map((t) => t.id)).toEqual([HAKATA.id, HAMANAKA.id]);
    // 何もない範囲の応答(0 件)でも消えない →「No toilet data」にならない
    useMapStore.getState().setToilets([]);
    expect(useMapStore.getState().toilets).toEqual([HAMANAKA]);
  });

  it("keeps the pin in the window before the delayed select()", () => {
    useMapStore.getState().pinToilet(HAMANAKA);
    useMapStore.getState().setToilets([]);
    expect(useMapStore.getState().toilets).toEqual([HAMANAKA]);
  });

  it("releases the pin once the user closes the sheet or selects another toilet", () => {
    const s = useMapStore.getState();
    s.pinToilet(HAMANAKA);
    s.select(HAMANAKA.id);
    useMapStore.getState().select(HAKATA.id);
    expect(useMapStore.getState().pinnedToilet).toBeNull();
    useMapStore.getState().setToilets([HAKATA]);
    expect(useMapStore.getState().toilets).toEqual([HAKATA]);

    useMapStore.getState().pinToilet(HAMANAKA);
    useMapStore.getState().select(HAMANAKA.id);
    useMapStore.getState().select(null);
    expect(useMapStore.getState().pinnedToilet).toBeNull();
  });
});

describe("highlighted pin after closing the sheet (#75)", () => {
  it("keeps the last selected toilet highlighted after the sheet is closed", () => {
    const s = useMapStore.getState();
    s.pinToilet(HAMANAKA);
    s.select(HAMANAKA.id);
    expect(useMapStore.getState().highlightedId).toBe(HAMANAKA.id);
    useMapStore.getState().select(null);
    expect(useMapStore.getState().selectedId).toBeNull();
    expect(useMapStore.getState().highlightedId).toBe(HAMANAKA.id);
  });

  it("moves the highlight when another toilet is selected", () => {
    useMapStore.getState().select(HAMANAKA.id);
    useMapStore.getState().select(null);
    useMapStore.getState().select(HAKATA.id);
    expect(useMapStore.getState().highlightedId).toBe(HAKATA.id);
  });
});
