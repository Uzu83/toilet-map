"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";

const STORAGE_KEY = "toilet-map.onboarding.dismissed";

const subscribe = () => () => {};
const getServer = () => true; // SSR は表示しない(後でハイドレートで判定)
const getClient = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

// 色凡例(青=声かけ不要 / 黄=一声 / 赤=要許可)の太字は next-intl の t.rich() で描画する。
// JSX 側は {t.rich("colorLine", { b: (chunks) => <b>{chunks}</b> })}(下部参照)。
//
// WHY (#13 の独自 renderBold を廃し t.rich に統一 — この rebase 時に実データで検証して確定):
//   colorLine は messages/{ja,en,ko,zh}.json で `<b>青</b>=…` のタグ付き ICU メッセージ
//   (4 ファイルとも <b>…</b> で揃うのを確認済み)。タグ付きメッセージは t.rich() で描画するのが
//   next-intl の正しい API で、プレーンな t() で参照するのは誤用。Tranche B1 では t() 参照時に
//   太字にならず「onboarding.colorLine」の生キーが出る壊れ方を実際に観測した(use-intl の版により
//   throw かフォールバック表示かは分かれる — Codex の異モデルレビューで指摘 — が、いずれにせよ
//   正しい描画にはならない)。#13 は renderBold(= t() の生文字列を正規表現でパース)で回避しようと
//   したが、それ自体 t() を呼ぶため同じ誤用パスを踏む(=本番で壊れていた可能性)。さらに [B5] が
//   挙げた「他ページが colorLine を t() で参照する」後方互換懸念は grep で該当 0(参照は OnboardingCard
//   のみ)と判明し前提が崩れている。よって t.rich() + b ハンドラ(法務ページの t.rich(..., { link })
//   と同一パターン)が正しく安全(rebase 統合後 en で太字描画 + IntlError 無しを Playwright で確認)。

export function OnboardingCard() {
  const t = useTranslations("onboarding");
  const locale = useLocale();
  const dismissedFromStorage = useSyncExternalStore(subscribe, getClient, getServer);
  const [localDismissed, setLocalDismissed] = useState(false);
  const dismissed = dismissedFromStorage || localDismissed;

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Safari プライベートモード等
    }
    setLocalDismissed(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("loo-onboarding-dismissed"));
    }
  }, []);

  if (dismissed) return null;

  // 日本語以外のロケール(海外からの旅行者想定)には「日本のトイレの使い方」を案内
  const showEtiquette = locale !== "ja";

  return (
    <div className="site-overlay">
      <div className="site-dialog" role="dialog" aria-labelledby="onboarding-title">
        <div className="mb-3 flex items-start justify-between">
          <h2 id="onboarding-title" className="text-lg font-bold text-[var(--ink)]">
            {t("welcome")}
          </h2>
          <button
            type="button"
            onClick={dismiss}
            aria-label="close"
            className="site-icon-btn"
          >
            ×
          </button>
        </div>

        <p className="mb-4 text-sm leading-relaxed text-[var(--ink)]">{t("intro")}</p>

        <ul className="mb-5 list-disc space-y-2 pl-5 text-sm text-[var(--ink)]">
          <li>
            {/*
              WHY (t.rich() + b ハンドラ):
                colorLine は "<b>青</b>=声かけ不要 / …" のタグ付き ICU メッセージ。
                t() で取ると next-intl が IntlError を投げ生キーが表示される(本番バグ)。
                t.rich() にタグハンドラを渡すことで next-intl が安全に React ノードへ変換する。
                法務ページの t.rich("..."、{ link: … }) と同じパターン。
            */}
            {t.rich("colorLine", { b: (chunks) => <b>{chunks}</b> })}
          </li>
          <li>{t("pinTap")}</li>
          <li>{t("review")}</li>
          <li>{t("favorite")}</li>
        </ul>

        {showEtiquette && (
          <div className="mb-4 border-t border-[var(--rule)] pt-3">
            <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{t("etiquetteTitle")}</p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-[var(--ink)]">
              <li>{t("etiquetteSit")}</li>
              <li>{t("etiquettePaper")}</li>
              <li>{t("etiquetteFlush")}</li>
              <li>{t("etiquetteNoStand")}</li>
            </ul>
          </div>
        )}

        <p className="site-note mb-4">{t("disclaimer")}</p>

        <button type="button" onClick={dismiss} className="site-btn h-12 w-full text-base">
          {t("start")}
        </button>
      </div>
    </div>
  );
}
