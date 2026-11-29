import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { absUrl, languageAlternates, baseOpenGraph } from "@/lib/urls";
import { SITE_TEAM } from "@/lib/contact";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privacy" });
  const path = "/privacy";
  return {
    title: t("metaTitle"),
    // #36 — metaDescription キーを追加(seo-writer が 4 ロケールに投入済み)。
    description: t("metaDescription"),
    alternates: { canonical: absUrl(locale, path), languages: languageAlternates(path) },
    // #34 — og:locale/type/siteName を確保。
    openGraph: { ...baseOpenGraph(locale), title: t("metaTitle"), description: t("metaDescription"), url: absUrl(locale, path) },
    // #34 C6 — layout デフォルト { index: true, follow: true } 済み。冗長除去。
  };
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("privacy");
  const tn = await getTranslations("nav");
  const tl = await getTranslations("legalNotice");
  const isJa = locale === routing.defaultLocale;
  return (
    <article className="site-article space-y-4">
      {/* WHY: テキストリンク(16px)→ 明確な filled ボタン(44px)に変更。Google 流入をアプリに送客する導線強化 + WCAG 2.5.5 タップ領域確保 */}
      <Link
        href="/"
        className="site-text-link"
      >
        {tn("backToMap")}
      </Link>
      <h1>{t("title")}</h1>
      {!isJa && (
        <p className="site-note">
          {tl("translationNote")}
        </p>
      )}
      <p>{t("intro", { team: SITE_TEAM })}</p>

      <h2>{t("collectTitle")}</h2>
      <ul className="list-disc pl-5">
        <li>{t("collectLocation")}</li>
        <li>{t("collectReview")}</li>
        <li>{t("collectIp")}</li>
      </ul>

      <h2>{t("thirdPartyTitle")}</h2>
      <p>{t("thirdParty")}</p>

      <h2>{t("analyticsTitle")}</h2>
      <p>{t("analytics")}</p>

      <h2>{t("contactTitle")}</h2>
      <p>
        {t.rich("contactBody", {
          link: (chunks) => (
            <Link href="/contact" className="site-inline-link">
              {chunks}
            </Link>
          ),
        })}
      </p>

      <p className="site-note pt-6">{t("lastUpdated")}</p>
    </article>
  );
}
