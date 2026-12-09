"use client";

import { create } from "zustand";
import type { DistanceMode, SearchOrigin } from "@/lib/listOrigin";
import type { Toilet, ToiletSubmission } from "@/types/toilet";

export type Filters = {
  washlet: boolean;
  diaperTable: boolean;
  universal: boolean;
  favoritesOnly: boolean;
};

const DEFAULT_FILTERS: Filters = {
  washlet: false,
  diaperTable: false,
  universal: false,
  favoritesOnly: false,
};

export type View = "map" | "list";

export type MapNotice = { kind: "deepLinkMissing" | "locateDenied" };

type MapState = {
  toilets: Toilet[];
  /** bbox 取得結果を入れる。pinnedToilet があれば、結果に無くても残す(#70) */
  setToilets: (t: Toilet[]) => void;
  /**
   * 共有リンク(?id=)で開いた施設。表示範囲の取得結果が届く前や、古い範囲の応答で一覧が
   * 置き換わってもピンが消えないよう、別のピンを選ぶかシートを閉じるまで一覧に残す(#70)。
   */
  pinnedToilet: Toilet | null;
  pinToilet: (t: Toilet) => void;
  selectedId: string | null;
  select: (id: string | null) => void;
  /**
   * 最後に選んだ施設。詳細カードを閉じても(selectedId=null)残し、そのピンを選択中の見た目の
   * ままにして、ほかのピンと区別できるようにする(#75)。別のピンを選ぶとそちらに移る。
   */
  highlightedId: string | null;
  userPos: { lat: number; lng: number } | null;
  setUserPos: (p: { lat: number; lng: number } | null) => void;

  /** 検索で確定した地点（距離原点とは別。セッションのみ） */
  searchOrigin: SearchOrigin | null;
  setSearchOrigin: (o: SearchOrigin | null) => void;
  /** リスト距離の基準。既定 here（GPS/博多）。search はユーザーが明示切替したときだけ */
  distanceMode: DistanceMode;
  setDistanceMode: (m: DistanceMode) => void;

  // リスト→マップ遷移などで「次にマップが mount したら飛んでね」と伝えるトークン
  flyToTarget: { lat: number; lng: number; zoom?: number } | null;
  setFlyToTarget: (t: { lat: number; lng: number; zoom?: number } | null) => void;

  loading: boolean;
  setLoading: (b: boolean) => void;

  filters: Filters;
  loadFilters: () => void;
  toggleFilter: (key: keyof Filters) => void;
  resetFilters: () => void;

  view: View;
  setView: (v: View) => void;

  favorites: Set<string>;
  loadFavorites: () => void;
  toggleFavorite: (id: string) => void;

  // トイレ追加申請フロー(Phase 2): 中央ピン方式
  addMode: boolean;
  setAddMode: (b: boolean) => void;
  // addMode 中の地図中心(中央ピンの指す座標)。AddModeWatcher が moveend で更新する
  addDraft: { lat: number; lng: number } | null;
  setAddDraft: (d: { lat: number; lng: number } | null) => void;
  // bbox 内の pending 申請(薄色ピン)
  pendingSubmissions: ToiletSubmission[];
  setPendingSubmissions: (s: ToiletSubmission[]) => void;
  // pending ピンの追認(「ここにトイレがある」)対象。set されると確認モーダルを出す
  confirmTarget: { id: string; lat: number; lng: number; name: string | null } | null;
  setConfirmTarget: (t: { id: string; lat: number; lng: number; name: string | null } | null) => void;
  // 申請/追認の成功後にトイレ・pending を再取得させるトークン
  dataVersion: number;
  bumpData: () => void;

  // 無効な共有リンク / 位置情報拒否。バナーは MapContainer の外(ToiletMap)で出す。
  notice: MapNotice | null;
  setNotice: (notice: MapNotice | null) => void;
};

const FAV_KEY = "toilet-map.favorites";
const FILTERS_KEY = "toilet-map.filters";

function readFavorites(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return new Set(parsed.filter((x): x is string => typeof x === "string"));
  } catch {
    // ignore
  }
  return new Set();
}

function persistFavorites(s: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...s]));
  } catch {
    // ignore
  }
}

function readFilters(): Filters {
  if (typeof window === "undefined") return DEFAULT_FILTERS;
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const parsed = JSON.parse(raw) as Partial<Filters>;
    return {
      washlet: !!parsed.washlet,
      diaperTable: !!parsed.diaperTable,
      universal: !!parsed.universal,
      favoritesOnly: !!parsed.favoritesOnly,
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

function persistFilters(f: Filters) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(f));
  } catch {
    // ignore
  }
}

export const useMapStore = create<MapState>((set, get) => ({
  toilets: [],
  setToilets: (toilets) => set((s) => ({ toilets: withPinned(toilets, s.pinnedToilet) })),
  pinnedToilet: null,
  pinToilet: (t) => set((s) => ({ pinnedToilet: t, toilets: withPinned(s.toilets, t) })),
  selectedId: null,
  highlightedId: null,
  select: (selectedId) =>
    set((s) => ({
      selectedId,
      highlightedId: selectedId ?? s.highlightedId,
      // 共有リンクの施設から離れたら(別ピン選択・シートを閉じる)固定を解く。
      pinnedToilet: s.pinnedToilet && s.pinnedToilet.id === selectedId ? s.pinnedToilet : null,
      // 無効共有リンク案内は、ユーザーが別ピンを開けたら用済み。locateDenied は残す。
      notice:
        selectedId && s.notice?.kind === "deepLinkMissing" ? null : s.notice,
    })),
  userPos: null,
  setUserPos: (userPos) => set({ userPos }),

  searchOrigin: null,
  setSearchOrigin: (searchOrigin) => set({ searchOrigin }),
  distanceMode: "here",
  setDistanceMode: (distanceMode) => set({ distanceMode }),

  flyToTarget: null,
  setFlyToTarget: (flyToTarget) => set({ flyToTarget }),

  loading: false,
  setLoading: (loading) => set({ loading }),

  filters: DEFAULT_FILTERS,
  loadFilters: () => set({ filters: readFilters() }),
  toggleFilter: (key) =>
    set((s) => {
      const next = { ...s.filters, [key]: !s.filters[key] };
      persistFilters(next);
      return { filters: next };
    }),
  resetFilters: () => {
    persistFilters(DEFAULT_FILTERS);
    set({ filters: DEFAULT_FILTERS });
  },

  view: "map",
  setView: (view) => set({ view }),

  favorites: new Set<string>(),
  loadFavorites: () => set({ favorites: readFavorites() }),
  toggleFavorite: (id) => {
    const next = new Set(get().favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    persistFavorites(next);
    set({ favorites: next });
  },

  addMode: false,
  // addMode を切り替えると下書き位置はリセットする(入りも抜けも clean な状態から)
  setAddMode: (addMode) => set({ addMode, addDraft: null }),
  addDraft: null,
  setAddDraft: (addDraft) => set({ addDraft }),
  pendingSubmissions: [],
  setPendingSubmissions: (pendingSubmissions) => set({ pendingSubmissions }),
  confirmTarget: null,
  setConfirmTarget: (confirmTarget) => set({ confirmTarget }),
  dataVersion: 0,
  bumpData: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),

  notice: null,
  setNotice: (notice) => set({ notice }),
}));

/** pinned が一覧に無ければ末尾に足す(同じ id は二重にしない)。 */
export function withPinned(toilets: Toilet[], pinned: Toilet | null): Toilet[] {
  if (!pinned || toilets.some((t) => t.id === pinned.id)) return toilets;
  return [...toilets, pinned];
}

export function applyFilters(toilets: Toilet[], filters: Filters, favorites: Set<string>): Toilet[] {
  return toilets.filter((t) => {
    if (filters.washlet && !t.has_washlet) return false;
    if (filters.diaperTable && !t.has_diaper_table) return false;
    if (filters.universal && !t.is_universal) return false;
    if (filters.favoritesOnly && !favorites.has(t.id)) return false;
    return true;
  });
}
