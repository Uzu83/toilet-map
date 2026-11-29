import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { absUrl, languageAlternates, baseOpenGraph } from "@/lib/urls";
import { FeedbackForm } from "@/components/FeedbackForm";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact" });
  const path = "/contact";
  return {
    title: t("metaTitle"),
    // #36
    description: t("metaDescription"),
    alternates: { canonical: absUrl(locale, path), languages: languageAlternates(path) },
    // #34
    openGraph: { ...baseOpenGraph(locale), title: t("metaTitle"), description: t("metaDescription"), url: absUrl(locale, path) },
    // #34 C6 — layout デフォルト済み。冗長除去。
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("contact");
  const tn = await getTranslations("nav");
  const tl = await getTranslations("legalNotice");
  const isJa = locale === routing.defaultLocale;

  return (
    <article className="site-article space-y-5">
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

      <p>{t("intro")}</p>

      <FeedbackForm />

      <h2 className="pt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">{t("helpfulTitle")}</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>{t("helpful1")}</li>
        <li>{t("helpful2")}</li>
        <li>{t("helpful3")}</li>
        <li>{t("helpful4")}</li>
      </ul>

      <h2 className="pt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">{t("reportTitle")}</h2>
      <p>{t("reportBody")}</p>
    </article>
  );
}
