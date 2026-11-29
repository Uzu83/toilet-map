"use client";

import { useTranslations } from "next-intl";
import { Compass } from "lucide-react";

export function CompassBadge() {
  const t = useTranslations("map");
  return (
    <div
      aria-label={t("northBadge")}
      className="map-compass"
    >
      <Compass className="h-5 w-5" />
      <span className="sr-only">{t("northBadge")}</span>
    </div>
  );
}
