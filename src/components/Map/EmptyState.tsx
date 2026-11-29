"use client";

import { useTranslations } from "next-intl";

export function EmptyState({ filtered }: { filtered: boolean }) {
  const t = useTranslations("map");
  return (
    // SearchBar は top-16 + min-h-11。カードの pointer-events-auto が検索入力を奪わないようその下へ。
    <div className="pointer-events-none absolute inset-x-0 top-[calc(4rem+2.75rem+0.5rem)] z-1000 mx-auto max-w-sm px-4">
      {/* pointer-events-none: カードに操作はない。auto だと検索サジェストのタップを奪う。 */}
      <div className="map-chrome p-4 text-center">
        {filtered ? (
          <>
            <p className="text-sm font-semibold text-[var(--ink)]">
              {t("emptyFiltered")}
            </p>
            <p className="site-note mt-1">{t("emptyFilteredHint")}</p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-[var(--ink)]">
              {t("emptyArea")}
            </p>
            <p className="site-note mt-1">{t("emptyAreaHint")}</p>
          </>
        )}
      </div>
    </div>
  );
}
