"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Clock,
  ExternalLink,
  Heart,
  MessageSquarePlus,
  Share2,
  X,
} from "lucide-react";
import { Stars } from "./Stars";
import { routing } from "@/i18n/routing";
import { useMapStore } from "@/store/mapStore";
import { ACCESS_BADGE_COLORS, effectiveAccess, isInferredPin, isUnconfirmed } from "@/types/toilet";
import { bearingDeg, bearingIndex, formatDistance, haversineMeters } from "@/lib/geo";
import { is24h } from "@/lib/openingHours";
import { trackEvent } from "@/lib/analytics";
import { toiletDisplayName } from "@/lib/toiletSeo";
import { usableToiletName } from "@/lib/toiletName";
import { ReviewForm } from "../ReviewForm";

export function PinSheet() {
  const t = useTranslations("pinSheet");
  const ta = useTranslations("access");
  const tc = useTranslations("compass");
  // 使い方ガイドのコピーは onboarding.etiquette* を再利用する。
  // WHY: 既に ja/en/ko/zh の 4 言語に翻訳済みの単一ソース。pinSheet 側に複製すると
  //      将来どちらかだけ直されて文言がドリフトするので、新規キーを作らず流用する。
  const to = useTranslations("onboarding");
  const locale = useLocale();
  const selectedId = useMapStore((s) => s.selectedId);
  const select = useMapStore((s) => s.select);
  const toilets = useMapStore((s) => s.toilets);
  const userPos = useMapStore((s) => s.userPos);
  const favorites = useMapStore((s) => s.favorites);
  const toggleFavorite = useMapStore((s) => s.toggleFavorite);
  const [reviewMode, setReviewMode] = useState<"normal" | "report" | null>(null);
  const [shared, setShared] = useState(false);
  // 使い方ガイド <details> の開閉状態。
  // WHY (初期値が「非 ja のとき open」の根拠):
  //   日本在住(ja)はトイレのマナーが既知なので畳んでノイズを減らす。
  //   訪日外国人想定(en/ko/zh)は LIXIL 調査で約 47% が操作ボタンを理解できないため、
  //   既定で開いて摩擦を下げる。既に開いた詳細シート内の付加情報なので 3 タップ動線は阻害しない。
  // WHY (open を prop で毎レンダー渡しせず state にする理由):
  //   native <details> に open prop を毎レンダー渡すと、お気に入り/共有などの state 変更で
  //   PinSheet が再レンダーされたとき、ユーザーが一度閉じたガイドが再び開いてしまう。
  //   onToggle で DOM の開閉を state に同期し、ユーザー操作を尊重する(初期値のみ上記ロジック)。
  const [guideOpen, setGuideOpen] = useState(locale !== routing.defaultLocale);

  const toilet = useMemo(
    () => toilets.find((t) => t.id === selectedId) ?? null,
    [toilets, selectedId]
  );
  if (!toilet) return null;

  const distInfo = userPos
    ? (() => {
        const m = haversineMeters(userPos, toilet);
        const idx = bearingIndex(bearingDeg(userPos, toilet));
        return `${formatDistance(m)} ${tc(String(idx))}${t("directionSuffix")}`;
      })()
    : null;

  const access = effectiveAccess(toilet);
  // バッジ背景は白文字 AA を満たす濃色版を使う(ACCESS_BADGE_COLORS の WHY 参照)。
  // 地図ピンの ACCESS_COLORS とは別定義 — ここに ACCESS_COLORS を使うとコントラスト不足が再発する。
  const accessBadgeColor = access ? ACCESS_BADGE_COLORS[access] : null;
  const accessLabel = access ? ta(`${access}.label`) : null;
  const unconfirmed = isUnconfirmed(toilet);
  const isInferred = isInferredPin(toilet);
  const fav = favorites.has(toilet.id);
  // WHY (なぜ &origin= を付けないのか / 将来 AI への警告):
  //   Google Maps の dir/?api=1 は origin 未指定だとデバイスのライブ現在地を起点に採用する。
  //   ここで Loo map の userPos(GPS 取得時点で固定され、移動すると陳腐化しうる)を &origin= に
  //   注入すると、かえって古い起点のルートになり改悪になる。親切心で origin を足さないこと。
  const mapsHref = `https://www.google.com/maps/dir/?api=1&destination=${toilet.lat},${toilet.lng}`;
  const name = toiletDisplayName(toilet, t("unnamed"));

  const onShare = async () => {
    const shareTitle = toiletDisplayName(toilet, t("shareDefault"));
    const accessSuffix = accessLabel ? ` (${accessLabel})` : "";
    const localePrefix = locale === routing.defaultLocale ? "" : `/${locale}`;
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${localePrefix}/toilet/${toilet.id}`
        : `${localePrefix}/toilet/${toilet.id}`;
    const shareText = `${shareTitle}${accessSuffix}\n${shareUrl}`;

    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        trackEvent("pin_share", { toiletId: toilet.id, method: "native" });
        return;
      } catch {
        // ユーザーキャンセル等
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShared(true);
      trackEvent("pin_share", { toiletId: toilet.id, method: "clipboard" });
      setTimeout(() => setShared(false), 1500);
    } catch {
      // 何もできない環境
    }
  };

  return (
    <>
      {/*
        WHY (max-h-[85vh] overflow-y-auto):
          営業時間行 + 使い方ガイド(非 ja は既定オープン)で内容が増え、小型モバイルでは
          ボトムシートが画面外へ伸びて上部見出しや操作ボタン(ここに行く/評価)が見切れる。
          シートを画面高の 85% に制限し、超過分はシート内スクロールにすることで、
          詳細量に依らず「ピンタップ → 詳細 → 行動」の 3 タップ動線を常に維持する。
        WHY (max-sm:max-h-[calc(100%-200px)]):
          スマホ幅ではカードが地図の大半を覆い、共有リンクや「View on map」で選んだピンが
          カードの裏に隠れていた(#75)。地図の高さから 200px(上部の検索バー約 108px +
          選択ピン約 64px + 余白)を引いた高さまでに抑え、カードの上に選択ピンが見える帯を残す。
          収まらない内容は従来どおりカード内スクロール。sm 以上は従来どおり。
      */}
      <div
        data-pin-sheet=""
        className="absolute inset-x-0 bottom-0 z-1000 mx-auto max-h-[85vh] w-full max-w-md overflow-y-auto max-sm:max-h-[calc(100%-200px)] border-t border-[var(--rule)] bg-[var(--paper)] p-4 pb-6">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-[var(--ink)]">{name}</h2>
            {distInfo && (
              <p className="text-xs text-[var(--muted)]">{distInfo}</p>
            )}
          </div>
          {/*
            WHY (min-w-11 min-h-11 + gap-1 の理由):
              旧実装 p-1.5 = アイコン 20px + パディング 12px = 実寸 32px → WCAG 2.5.5 の 44px 目安を下回る。
              min-w-11(44px) + min-h-11(44px) + inline-flex + items-center + justify-center で
              タップ領域を 44px 以上に確保しつつ、アイコン視覚サイズは 20px のまま変えない。
              gap-1(4px) を gap-0.5(2px) から広げることで「お気に入り↔共有↔閉じる」の誤タップを低減する
              (指幅 7–8mm を考慮した隣接ターゲット間の余白確保)。
          */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => toggleFavorite(toilet.id)}
              aria-pressed={fav}
              aria-label={fav ? t("favoriteRemove") : t("favoriteAdd")}
              className="site-icon-btn"
            >
              <Heart className={fav ? "h-5 w-5 fill-rose-500 text-rose-500" : "h-5 w-5 text-[var(--muted)]"} />
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-label={t("share")}
              className="site-icon-btn relative text-[var(--muted)]"
            >
              <Share2 className="h-5 w-5" />
              {shared && (
                <span className="absolute -bottom-6 right-0 whitespace-nowrap bg-[var(--ink)] px-1.5 py-0.5 text-[10px] text-[var(--paper)]">
                  {t("copied")}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => select(null)}
              aria-label={t("close")}
              className="site-icon-btn"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          {accessBadgeColor && accessLabel ? (
            <span
              className="access-badge access-badge-md access-badge-color"
              style={{ backgroundColor: accessBadgeColor }}
            >
              {accessLabel}
            </span>
          ) : (
            <span className="access-badge access-badge-md bg-[var(--tint)] text-[var(--ink)]">
              {t("noRating")}
            </span>
          )}
          {isInferred && (
            <span className="facility-label text-[var(--muted)]">
              {t("unconfirmed")}
            </span>
          )}
          {toilet.has_washlet && (
            <span className="facility-label">
              {t("washlet")}
            </span>
          )}
          {toilet.has_diaper_table && (
            <span className="facility-label">
              {t("diaperTable")}
            </span>
          )}
          {toilet.is_universal && (
            <span className="facility-label">
              {t("universal")}
            </span>
          )}
          {/*
            24時間バッジ。is24h は正準形 `24/7` のみ true(接尾辞・例外付きは false → 営業時間行で生表示)。
            色は sky 系で washlet(emerald)/diaper(pink)/universal(violet)と視覚的に区別する。
            推定ピン(isInferred)でも 24h なら従来の警告は別途出るが、24h はバッジで足りる
            ため重複しない(営業時間「行」は下で isInferred を除外している)。
          */}
          {is24h(toilet.opening_hours) && (
            <span className="facility-label">
              {t("open24h")}
            </span>
          )}
        </div>

        {isInferred && (
          <div className="mb-3 border-l-2 border-[var(--rule)] pl-2.5 text-xs text-[var(--ink)]">
            <p>
              {toilet.opening_hours
                ? t("inferredNoteWithHours", { hours: toilet.opening_hours })
                : t("inferredNoteNoHours")}
            </p>
          </div>
        )}

        <div className="mb-4 flex items-center gap-2 text-sm">
          <Stars value={toilet.avg_rating ?? 0} reviewCount={toilet.review_count} />
          <span className="text-[var(--ink)]">
            {toilet.avg_rating ? toilet.avg_rating.toFixed(1) : "—"}
          </span>
          <span className="text-[var(--muted)]">
            ({t("reviewCount", { count: toilet.review_count })}
            {unconfirmed && toilet.review_count > 0 ? ` · ${t("ratingNote")}` : ""})
          </span>
        </div>

        {/*
          営業時間行。表示条件 = !isInferred && opening_hours あり && !is24h。
          WHY (!isInferred ガード):
            isInferred =(source==="inferred" && review_count===0)。このピンは上の推定警告
            ブロック(inferredNoteWithHours)内で既に営業時間を表示済みなので、ここで再掲すると
            二重表示になる。「非推定」は単なる source!=="inferred" ではなく isInferred が false の意。
          WHY (!is24h ガード):
            24h のときは上のバッジで「24時間」と示しており、'24/7' を営業時間行に出しても情報量がない。
          break-words / [overflow-wrap:anywhere]: OSM の opening_hours は長い構文文字列(例
            'Mo-Fr 09:00-17:00; Sa 10:00-15:00')になり得るため、シート幅を超えないよう折り返す。
        */}
        {!isInferred && toilet.opening_hours && !is24h(toilet.opening_hours) && (
          <div className="mb-4 flex items-start gap-1.5 text-xs text-[var(--muted)]">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-words [overflow-wrap:anywhere]">
              {t("openingHoursLabel")}: {toilet.opening_hours}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="site-btn h-12"
          >
            <ExternalLink className="h-4 w-4" />
            {t("goHere")}
          </a>
          <button
            type="button"
            onClick={() => setReviewMode("normal")}
            className="site-btn-secondary h-12"
          >
            <MessageSquarePlus className="h-4 w-4" />
            {t("review")}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setReviewMode("report")}
          className="mt-2 w-full text-xs text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
        >
          {t("report")}
        </button>

        {/*
          日本のトイレ使い方ガイド(折り畳み)。
          コピーは onboarding.etiquette* を再利用(上の to フックの WHY 参照)。
          open は state(guideOpen)制御で、onToggle で DOM 開閉を state に同期する
          (再レンダーでユーザーが閉じたガイドが勝手に開かないように。guideOpen の WHY 参照)。
        */}
        <details
          open={guideOpen}
          onToggle={(e) => setGuideOpen((e.currentTarget as HTMLDetailsElement).open)}
          className="mt-3 border-t border-[var(--rule)] pt-3"
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-[var(--muted)]">
            {to("etiquetteTitle")}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--muted)]">
            <li>{to("etiquetteSit")}</li>
            <li>{to("etiquettePaper")}</li>
            <li>{to("etiquetteFlush")}</li>
            <li>{to("etiquetteNoStand")}</li>
          </ul>
        </details>
      </div>

      {reviewMode && (
        <ReviewForm
          toiletId={toilet.id}
          toiletName={usableToiletName(toilet.name)}
          mode={reviewMode}
          onClose={() => setReviewMode(null)}
        />
      )}
    </>
  );
}

