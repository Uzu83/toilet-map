"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { ACCESS_COLORS, ACCESS_KEYS } from "@/types/toilet";

export function PinLegend() {
  const t = useTranslations("legend");
  const ta = useTranslations("access");
  const [open, setOpen] = useState(true);

  return (
    <div className="absolute bottom-4 left-3 z-1000">
      {/*
        WHY (min-h-11 の理由):
          旧実装 py-1 = 上下 4px × 2 + テキスト行高 ≈ 25px → 44px 目安を大幅に下回る。
          min-h-11(44px) + inline-flex + items-center でタップ領域を確保。
          text-[11px] / px-2 の視覚サイズは変えない。
          地図左下コーナーのコンパクトな配置を維持するためパディング増量より min-h を使う。
      */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="map-chrome inline-flex min-h-11 items-center gap-1 px-2 text-[11px] font-semibold text-[var(--muted)]"
      >
        {t("title")}
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
      </button>
      {open && (
        <div className="map-chrome border-t-0 p-2 text-[11px]">
          {ACCESS_KEYS.map((k) => (
            <div key={k} className="flex items-center gap-2 py-0.5">
              <span
                className="h-3 w-3 shrink-0"
                style={{ backgroundColor: ACCESS_COLORS[k] }}
              />
              <span className="text-[var(--ink)]">{ta(`${k}.label`)}</span>
            </div>
          ))}
          <div className="mt-1 flex items-center gap-2 border-t border-[var(--rule)] pt-1">
            <span className="h-3 w-3 shrink-0 bg-[#9CA3AF]" />
            <span className="text-[var(--muted)]">{t("unranked")}</span>
          </div>
          <div className="flex items-center gap-2 py-0.5">
            <span
              className="h-3 w-3 shrink-0"
              style={{ backgroundColor: "transparent", border: "2px dashed #3B82F6" }}
            />
            <span className="text-[var(--muted)]">{t("inferred")}</span>
          </div>
        </div>
      )}
    </div>
  );
}
