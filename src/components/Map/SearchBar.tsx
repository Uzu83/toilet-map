"use client";

import { useRef, useState } from "react";
import { useMap } from "react-leaflet";
import { useTranslations } from "next-intl";
import { Loader2, Search, X } from "lucide-react";
import { distanceModeAfterSearchConfirm, parseNominatimSearchOrigin } from "@/lib/listOrigin";
import { searchEnterAction } from "@/lib/searchConfirm";
import { useMapStore } from "@/store/mapStore";

type NominatimResult = {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
};

const NOMINATIM = "https://nominatim.openstreetmap.org/search";

async function geocode(q: string, signal: AbortSignal): Promise<NominatimResult[]> {
  if (!q.trim()) return [];
  const params = new URLSearchParams({
    q,
    format: "json",
    addressdetails: "0",
    limit: "5",
    countrycodes: "jp",
    "accept-language": "ja",
  });
  const res = await fetch(`${NOMINATIM}?${params}`, { signal, cache: "no-store" });
  if (!res.ok) return [];
  return (await res.json()) as NominatimResult[];
}

export function SearchBar() {
  const t = useTranslations("search");
  const map = useMap();
  const setSearchOrigin = useMapStore((s) => s.setSearchOrigin);
  const setDistanceMode = useMapStore((s) => s.setDistanceMode);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [resultsQuery, setResultsQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 通信中に Enter したとき、戻った先頭候補へ進む。
  const confirmWhenReadyRef = useRef(false);

  const select = (r: NominatimResult) => {
    const origin = parseNominatimSearchOrigin(r);
    // 開いていたピン詳細を閉じ、?id= を外す。距離は検索地点に切り替える（#33）。
    useMapStore.getState().select(null);
    if (origin) {
      map.flyTo([origin.lat, origin.lng], 16, { duration: 0.7 });
      setSearchOrigin(origin);
      setDistanceMode(distanceModeAfterSearchConfirm());
    }
    setOpen(false);
    setQ(r.name ?? r.display_name.split(",")[0] ?? "");
  };

  const startGeocode = (query: string, confirmFirst: boolean) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    confirmWhenReadyRef.current = false;
    setBusy(true);
    // 結果が返るまで空表示にしない。Enter 直後の「見つからない」を防ぐ。
    setOpen(false);
    void (async () => {
      try {
        const r = await geocode(query, ac.signal);
        if (ac.signal.aborted) return;
        const takeFirst = confirmFirst || confirmWhenReadyRef.current;
        confirmWhenReadyRef.current = false;
        setResults(r);
        setResultsQuery(query.trim());
        if (takeFirst && r[0]) {
          select(r[0]);
          return;
        }
        setOpen(true);
      } catch {
        if (ac.signal.aborted) return;
        confirmWhenReadyRef.current = false;
        setResults([]);
        setResultsQuery(query.trim());
        setOpen(true);
      } finally {
        if (!ac.signal.aborted) setBusy(false);
      }
    })();
  };

  // 入力 onChange で debounce 検索(useEffect ではなくイベントハンドラで実行する)
  const onInputChange = (next: string) => {
    setQ(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    confirmWhenReadyRef.current = false;
    // debounce 待ち中に旧 fetch が完了すると旧候補が復活する（GPT F001）
    abortRef.current?.abort();
    abortRef.current = null;
    setResults([]);
    setResultsQuery("");
    setOpen(false);
    // abort した通信の finally は busy を下ろさない。残すとデバウンス中の
    // Enter が、もう存在しないリクエストを待つ。
    setBusy(false);
    if (!next.trim()) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      startGeocode(next, false);
    }, 350);
  };

  const onEnter = (isComposing: boolean) => {
    const action = searchEnterAction({
      isComposing,
      currentQuery: q,
      open,
      resultCount: results.length,
      resultsQuery,
      busy,
      pending: timerRef.current !== null,
    });
    if (action === "ignore") return;
    if (action === "select-first") {
      const first = results[0];
      if (first) select(first);
      return;
    }
    if (action === "show-no-results") {
      // この語の検索が 0 件で終わったあとだけ空表示する。地図は動かさない。
      setOpen(true);
      return;
    }
    if (action === "wait-for-current") {
      confirmWhenReadyRef.current = true;
      return;
    }
    startGeocode(q, true);
  };

  const showNoResults = open && results.length === 0 && q.trim().length > 0 && !busy;

  return (
    /*
      WHY (max-[36rem]:pr-16):
        方位バッジ(.map-compass)は right: 0.75rem・幅 40px で、検索行(top-16)と縦に重なる。
        検索は w-full max-w-md のため、ビューポートが約 33.5rem 以下だと右端がバッジに食われる。
        狭い幅だけ右パディング 4rem を取り、バッジとの間を空ける。広い画面では中央寄せのまま。
    */
    <div data-map-top-overlay="" className="absolute left-1/2 top-16 z-1000 w-full max-w-md -translate-x-1/2 pl-2 pr-2 max-[36rem]:pr-16">
      <div className="relative">
        {/*
          WHY (min-h-11 の理由):
            旧実装 py-1.5 = 上下 6px × 2 + input 行高(20px) = 32px → 44px 目安を下回る。
            min-h-11(44px) を付けることでタップ領域を確保しつつ、
            px-3 の横パディングは変えない。
          WHY (クリアボタンの min-h-11 min-w-11):
            p-0.5 だとクリア × が 24px 程度。44px に拡大して誤タップを防ぐ。
        */}
        <div className="map-chrome flex min-h-11 items-center gap-2 px-3">
          <Search className="h-4 w-4 text-[var(--muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => onInputChange(e.target.value)}
            onFocus={() => (results.length > 0 || showNoResults) && setOpen(true)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const composing = e.nativeEvent.isComposing || e.keyCode === 229;
              if (composing) return;
              e.preventDefault();
              onEnter(false);
            }}
            placeholder={t("placeholder")}
            className="flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
          {busy && <Loader2 className="h-4 w-4 animate-spin text-[var(--muted)]" />}
          {q && !busy && (
            <button
              type="button"
              onClick={() => {
                onInputChange("");
              }}
              aria-label={t("clear")}
              className="site-icon-btn"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {open && results.length > 0 && (
          <ul className="site-panel absolute inset-x-0 top-12 max-h-64 overflow-y-auto">
            {results.map((r) => (
              <li key={r.place_id}>
                <button
                  type="button"
                  onClick={() => select(r)}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--tint)]"
                >
                  <span className="block font-semibold text-[var(--ink)]">
                    {r.name ?? r.display_name.split(",")[0]}
                  </span>
                  <span className="line-clamp-1 text-[11px] text-[var(--muted)]">
                    {r.display_name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {showNoResults && (
          <div
            role="status"
            className="site-panel absolute inset-x-0 top-12 px-3 py-3"
          >
            <p className="text-sm font-semibold text-[var(--ink)]">
              {t("noResults")}
            </p>
            <p className="site-note mt-0.5">{t("noResultsHint")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
