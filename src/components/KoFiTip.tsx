"use client";

import { useTranslations } from "next-intl";
import { KO_FI_URL } from "@/lib/contact";
import { trackEvent } from "@/lib/analytics";

type KoFiTipSource = "toilet" | "about" | "area";

export function KoFiTip({ source }: { source: KoFiTipSource }) {
  const t = useTranslations("kofi");

  return (
    <aside className="border-t border-[var(--rule)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
      <p>{t("message")}</p>
      <a
        href={KO_FI_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackEvent("ko_fi_click", { source })}
        className="site-text-link mt-1 text-sm font-semibold"
      >
        {t("cta")}
      </a>
    </aside>
  );
}
