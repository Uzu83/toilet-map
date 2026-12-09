"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDataUpdatedDate, normalizeYmd } from "@/lib/dataUpdatedDate";

/**
 * #74 — 地図メイン画面の右下、著作権表記のすぐ上に「データの最終更新日: 2026年12月1日」を出す。
 * 日付が取れないとき(未取得・失敗・マイグレーション未適用)は何も描かない。
 * pointer-events-none で地図のドラッグ・タップを邪魔しない。
 */
export function DataUpdatedDate() {
  const t = useTranslations("map");
  const locale = useLocale();
  const [ymd, setYmd] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/data-updated", { signal: ac.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { date?: unknown } | null) => setYmd(normalizeYmd(json?.date)))
      .catch(() => {});
    return () => ac.abort();
  }, []);

  const date = ymd ? formatDataUpdatedDate(ymd, locale) : null;
  if (!date) return null;

  return (
    <p
      data-data-updated=""
      className="pointer-events-none absolute bottom-[18px] right-0 z-1000 max-w-full bg-white/80 px-[5px] text-[11px] leading-[1.4] text-[#333]"
    >
      {t("dataUpdated", { date })}
    </p>
  );
}
