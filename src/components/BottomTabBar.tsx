"use client";

import { useTranslations } from "next-intl";
import { List, Map as MapIcon } from "lucide-react";
import { useMapStore, type View } from "@/store/mapStore";

const TABS: { key: View; icon: React.ReactNode }[] = [
  { key: "map", icon: <MapIcon className="h-5 w-5" /> },
  { key: "list", icon: <List className="h-5 w-5" /> },
];

export function BottomTabBar() {
  const t = useTranslations("tab");
  const view = useMapStore((s) => s.view);
  const setView = useMapStore((s) => s.setView);
  const selectedId = useMapStore((s) => s.selectedId);

  // PinSheet が出ている時はかぶるので非表示
  if (selectedId) return null;

  return (
    <nav
      aria-label={t("switchView")}
      className="site-tabbar"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0) + 4px)" }}
    >
      {TABS.map((tab) => {
        const active = view === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => setView(tab.key)}
            aria-pressed={active}
            className="site-tab"
          >
            {tab.icon}
            <span>{t(tab.key)}</span>
          </button>
        );
      })}
    </nav>
  );
}
