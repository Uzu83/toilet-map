"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { pinPanOffsetY } from "@/lib/selectedPinOffset";
import { useMapStore } from "@/store/mapStore";

// Tailwind の sm(640px)と同じ。これ未満の幅でだけカードの高さを抑えている(PinSheet)。
const NARROW_QUERY = "(max-width: 639px)";

function isVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

/**
 * #75 — スマホ幅で詳細カードを開いたとき、選択ピンがカード(や上部の検索バー)の裏に
 * あれば、カードの上の見える範囲へ入るよう地図を縦にずらす。
 * 共有リンクの flyTo や、リストからの flyTo と競合しないよう moveend の後に判定する。
 */
export function SelectedPinOffset() {
  const map = useMap();
  const selectedId = useMapStore((s) => s.selectedId);
  const toilets = useMapStore((s) => s.toilets);
  const toilet = selectedId ? toilets.find((t) => t.id === selectedId) ?? null : null;
  const lat = toilet?.lat;
  const lng = toilet?.lng;

  useEffect(() => {
    if (!selectedId || lat == null || lng == null) return;
    if (typeof window === "undefined" || !window.matchMedia(NARROW_QUERY).matches) return;

    let done = false;
    const adjust = () => {
      if (done) return;
      const container = map.getContainer();
      const sheet = container.parentElement?.querySelector<HTMLElement>("[data-pin-sheet]");
      if (!sheet || !isVisible(sheet)) return;
      const mapRect = container.getBoundingClientRect();
      const sheetRect = sheet.getBoundingClientRect();
      const pin = map.latLngToContainerPoint([lat, lng]);

      let topInset = 0;
      for (const el of document.querySelectorAll<HTMLElement>("[data-map-top-overlay]")) {
        if (!isVisible(el)) continue;
        const r = el.getBoundingClientRect();
        // 横方向でピンと重なる上部 UI だけを見る
        const pinX = mapRect.left + pin.x;
        if (pinX < r.left || pinX > r.right) continue;
        topInset = Math.max(topInset, r.bottom - mapRect.top);
      }

      const icon = container.querySelector<HTMLElement>(".toilet-pin-selected");
      const pinHeight = icon ? icon.offsetHeight : 64;
      const dy = pinPanOffsetY({
        pinY: pin.y,
        topInset,
        visibleBottom: sheetRect.top - mapRect.top,
        pinHeight,
      });
      done = true;
      map.off("moveend", adjust);
      if (dy !== 0) map.panBy([0, dy], { animate: true });
    };

    // カードの描画と flyTo(0.6s)の完了を待つ。flyTo 中なら、その moveend でもう一度判定する。
    const timer = window.setTimeout(adjust, 700);
    map.on("moveend", adjust);
    return () => {
      window.clearTimeout(timer);
      map.off("moveend", adjust);
    };
  }, [map, selectedId, lat, lng]);

  return null;
}
