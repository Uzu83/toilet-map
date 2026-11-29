"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useMapStore } from "@/store/mapStore";

export function LoadingIndicator() {
  const t = useTranslations("map");
  const loading = useMapStore((s) => s.loading);
  if (!loading) return null;
  return (
    <div className="map-chrome absolute right-3 top-28 z-1000 flex items-center gap-1.5 px-2.5 py-1 text-[11px] text-[var(--muted)]">
      <Loader2 className="h-3 w-3 animate-spin" />
      {t("loadingBadge")}
    </div>
  );
}
