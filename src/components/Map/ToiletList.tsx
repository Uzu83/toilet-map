"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Heart } from "lucide-react";
import {
  ACCESS_COLORS,
  effectiveAccess,
  isUnconfirmed,
  isInferredPin,
  type Toilet,
} from "@/types/toilet";
import { applyFilters, useMapStore } from "@/store/mapStore";
import { bearingDeg, bearingIndex, formatDistance, haversineMeters } from "@/lib/geo";
import { resolveListOrigin } from "@/lib/listOrigin";
import { toiletDisplayName } from "@/lib/toiletSeo";
import { FilterBar } from "./FilterBar";
import { Stars } from "./Stars";

export function ToiletList() {
  const t = useTranslations("list");
  const tp = useTranslations("pinSheet");
  const ta = useTranslations("access");
  const tc = useTranslations("compass");
  const toilets = useMapStore((s) => s.toilets);
  const filters = useMapStore((s) => s.filters);
  const favorites = useMapStore((s) => s.favorites);
  const userPos = useMapStore((s) => s.userPos);
  const searchOrigin = useMapStore((s) => s.searchOrigin);
  const distanceMode = useMapStore((s) => s.distanceMode);
  const setDistanceMode = useMapStore((s) => s.setDistanceMode);
  const select = useMapStore((s) => s.select);
  const setView = useMapStore((s) => s.setView);
  const setFlyToTarget = useMapStore((s) => s.setFlyToTarget);
  const toggleFavorite = useMapStore((s) => s.toggleFavorite);
  const loading = useMapStore((s) => s.loading);

  const origin = resolveListOrigin({ distanceMode, userPos, searchOrigin });

  const originLabel =
    distanceMode === "search" && searchOrigin
      ? t("originFromSearch", { name: searchOrigin.label })
      : userPos
        ? t("originFromHere")
        : t("originFromFallback");

  const items = useMemo(() => {
    const filtered = applyFilters(toilets, filters, favorites);
    return filtered
      .map((t) => ({
        toilet: t,
        distance: haversineMeters(origin, t),
        bearing: bearingDeg(origin, t),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 100);
  }, [toilets, filters, favorites, origin]);

  const onTap = (t: Toilet) => {
    // 先にマップを移動指定 → ビュー切替 → 選択。マップ mount 時に
    // FlyToWatcher が拾って flyTo する。
    setFlyToTarget({ lat: t.lat, lng: t.lng, zoom: 17 });
    setView("map");
    select(t.id);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--paper)]">
      <FilterBar visibleCount={items.length} />
      <div className="absolute inset-x-0 top-14 z-999 px-2">
        <div className="map-chrome mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
          <span className="truncate font-medium text-[var(--muted)]">{originLabel}</span>
          {searchOrigin && (
            <button
              type="button"
              onClick={() => setDistanceMode(distanceMode === "here" ? "search" : "here")}
              className="site-text-link shrink-0 min-h-11 px-1 text-[11px] font-medium"
            >
              {distanceMode === "here"
                ? t("measureFromSearch")
                : userPos
                  ? t("measureFromHere")
                  : t("measureFromFallback")}
            </button>
          )}
        </div>
      </div>
      <div className={`h-full overflow-y-auto pb-24 ${searchOrigin ? "pt-32" : "pt-[4.75rem]"}`}>
        {items.length === 0 && loading ? (
          <ul className="mx-auto max-w-2xl divide-y divide-[var(--rule)] px-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <li
                key={i}
                className="flex animate-pulse items-center gap-3 px-2 py-3"
              >
                <div className="h-3 w-3 shrink-0 bg-[var(--tint)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/2 bg-[var(--tint)]" />
                  <div className="h-2 w-1/3 bg-[var(--tint)]" />
                </div>
              </li>
            ))}
          </ul>
        ) : items.length === 0 ? (
          <div className="mx-auto mt-10 max-w-sm border border-[var(--rule)] bg-[var(--paper)] p-6 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">
              {t("noResults")}
            </p>
            <p className="site-note mt-1">{t("noResultsHint")}</p>
          </div>
        ) : (
          <ul className="mx-auto max-w-2xl divide-y divide-[var(--rule)] px-2">
            {items.map(({ toilet, distance, bearing }) => {
              const access = effectiveAccess(toilet);
              const accessColor = access ? ACCESS_COLORS[access] : null;
              const accessLabel = access ? ta(`${access}.label`) : null;
              const inferred = isInferredPin(toilet);
              const fav = favorites.has(toilet.id);
              const dir = tc(String(bearingIndex(bearing)));
              return (
                <li key={toilet.id}>
                  <button
                    type="button"
                    onClick={() => onTap(toilet)}
                    className="flex w-full items-center gap-3 px-2 py-3 text-left hover:bg-[var(--tint)]"
                  >
                    <span
                      className="h-3 w-3 shrink-0"
                      style={
                        inferred
                          ? {
                              backgroundColor: "transparent",
                              border: `1px dashed ${accessColor ?? "#3B82F6"}`,
                            }
                          : { backgroundColor: accessColor ?? "#9CA3AF" }
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">
                        {toiletDisplayName(toilet, tp("unnamed"))}
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {formatDistance(distance)} {dir}{tp("directionSuffix")}
                        {accessLabel && <> ・ {accessLabel}</>}
                        {inferred && <> ・ {t("unconfirmedShort")}</>}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1">
                        <Stars value={toilet.avg_rating ?? 0} reviewCount={toilet.review_count} size="sm" />
                        <span className="text-[10px] text-[var(--muted)] tabular-nums">
                          {toilet.avg_rating ? toilet.avg_rating.toFixed(1) : "—"}
                          ({toilet.review_count})
                          {isUnconfirmed(toilet) && toilet.review_count > 0 && ` ${t("referenceValue")}`}
                        </span>
                      </div>
                    </div>
                    <span
                      role="button"
                      aria-pressed={fav}
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(toilet.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleFavorite(toilet.id);
                        }
                      }}
                      className="site-icon-btn shrink-0"
                    >
                      <Heart
                        className={
                          fav
                            ? "h-4 w-4 fill-rose-500 text-rose-500"
                            : "h-4 w-4 text-zinc-400"
                        }
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

