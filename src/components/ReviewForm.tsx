"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Star, X } from "lucide-react";
import { ACCESS_COLORS, ACCESS_KEYS, type AccessLevel } from "@/types/toilet";
import { trackEvent } from "@/lib/analytics";

type Mode = "normal" | "report";
type Props = {
  toiletId: string;
  toiletName: string | null;
  mode: Mode;
  onClose: () => void;
};

export function ReviewForm({ toiletId, toiletName, mode, onClose }: Props) {
  const t = useTranslations("review");
  const ta = useTranslations("access");
  const tp = useTranslations("pinSheet");
  const [rating, setRating] = useState(0);
  const [accessLevel, setAccessLevel] = useState<AccessLevel | null>(null);
  const [hasWashlet, setHasWashlet] = useState<boolean | null>(null);
  const [hasPaper, setHasPaper] = useState<boolean | null>(null);
  const [hasSoap, setHasSoap] = useState<boolean | null>(null);
  const [hasDiaperTable, setHasDiaperTable] = useState<boolean | null>(null);
  const [openingHours, setOpeningHours] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const isReport = mode === "report";
  const displayName = toiletName ?? tp("unnamed");

  const submit = async () => {
    if (!isReport && (rating === 0 || !accessLevel)) {
      if (rating === 0 && !accessLevel) {
        setError(t("errBoth"));
      } else if (rating === 0) {
        setError(t("errStarOnly"));
      } else {
        setError(t("errAccessOnly"));
      }
      return;
    }
    setSubmitting(true);
    setError(null);
    const payload = isReport
      ? { toiletId, notAToilet: true, comment }
      : {
          toiletId,
          rating,
          accessLevel,
          hasWashlet,
          hasPaper,
          hasSoap,
          hasDiaperTable,
          openingHours: openingHours.trim() === "" ? null : openingHours.trim(),
          comment,
        };
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    setSubmitting(false);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error ?? t("errSubmit"));
      return;
    }
    setDone(true);
    trackEvent(isReport ? "report_submit" : "review_submit", {
      toiletId,
      ...(isReport ? {} : { rating, accessLevel }),
    });
    setTimeout(onClose, 1400);
  };

  return (
    <div className="site-overlay">
      <div className="site-dialog max-h-[min(90vh,40rem)]">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              {isReport ? t("titleReport") : t("titleNormal")}
            </h3>
            <p className="site-note">{displayName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="site-icon-btn"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {done ? (
          <p className="border border-[var(--rule)] p-4 text-center text-sm text-[var(--ink)]">
            {t("thanks")}
          </p>
        ) : isReport ? (
          <>
            <div className="mb-4 border-l-2 border-[var(--rule)] pl-3 text-sm text-[var(--ink)]">
              <p>{t("reportWarning")}</p>
            </div>
            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">
                {t("reportStatus")}
              </legend>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, 500))}
                rows={3}
                placeholder={t("reportPlaceholder")}
                className="site-field min-h-24 resize-none"
              />
            </fieldset>

            {error && <p className="mb-3 text-sm font-semibold text-[var(--ink)]">{error}</p>}

            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="site-btn h-12 w-full text-base"
            >
              {submitting ? t("submitting") : t("reportSubmit")}
            </button>
            <p className="site-note mt-2 text-center">{t("rateLimit")}</p>
          </>
        ) : (
          <>
            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">
                {t("cleanliness")}
              </legend>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={t("starN", { n })}
                    className="site-icon-btn"
                  >
                    <Star
                      className={
                        n <= rating
                          ? "h-8 w-8 fill-amber-400 text-amber-400"
                          : "h-8 w-8 text-[var(--rule)]"
                      }
                    />
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">
                {t("accessPermission")}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {ACCESS_KEYS.map((k) => {
                  const active = accessLevel === k;
                  const color = ACCESS_COLORS[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setAccessLevel(k)}
                      className="flex min-h-11 flex-col items-center gap-1 border p-3 text-xs font-medium"
                      style={{
                        borderColor: active ? "var(--ink)" : "var(--rule)",
                        backgroundColor: active ? "var(--tint)" : "var(--paper)",
                        color: "var(--ink)",
                      }}
                    >
                      <span className="h-3 w-3" style={{ backgroundColor: color }} />
                      {ta(`${k}.label`)}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="mb-4">
              <legend className="mb-1 text-sm font-semibold text-[var(--ink)]">
                {t("facilityLegend")}
              </legend>
              <p className="site-note mb-3">{t("facilityHint")}</p>
              <div className="space-y-2">
                <TriChoice
                  label={t("paperQ")}
                  value={hasPaper}
                  onChange={setHasPaper}
                  yes={t("yes")}
                  no={t("no")}
                  unknown={t("unknown")}
                />
                <TriChoice
                  label={t("washletQ")}
                  value={hasWashlet}
                  onChange={setHasWashlet}
                  yes={t("yes")}
                  no={t("no")}
                  unknown={t("unknown")}
                />
                <TriChoice
                  label={t("soapQ")}
                  value={hasSoap}
                  onChange={setHasSoap}
                  yes={t("yes")}
                  no={t("no")}
                  unknown={t("unknown")}
                />
                <TriChoice
                  label={t("diaperQ")}
                  value={hasDiaperTable}
                  onChange={setHasDiaperTable}
                  yes={t("yes")}
                  no={t("no")}
                  unknown={t("unknown")}
                />
              </div>
              <label className="mt-3 block text-xs font-medium text-[var(--ink)]">
                {t("hoursQ")}
                <input
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value.slice(0, 200))}
                  maxLength={200}
                  placeholder={t("hoursPlaceholder")}
                  className="site-field mt-1 font-normal"
                />
              </label>
            </fieldset>

            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">
                {t("comment")}
              </legend>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, 500))}
                rows={3}
                placeholder={t("commentPlaceholder")}
                className="site-field min-h-24 resize-none"
              />
            </fieldset>

            {error && <p className="mb-3 text-sm font-semibold text-[var(--ink)]">{error}</p>}

            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="site-btn h-12 w-full text-base"
            >
              {submitting ? t("submitting") : t("submit")}
            </button>
            <p className="site-note mt-2 text-center">{t("rateLimit")}</p>
          </>
        )}
      </div>
    </div>
  );
}

function TriChoice({
  label,
  value,
  onChange,
  yes,
  no,
  unknown,
}: {
  label: string;
  value: boolean | null;
  onChange: (v: boolean | null) => void;
  yes: string;
  no: string;
  unknown: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs font-medium text-[var(--ink)]">{label}</span>
      <div className="flex flex-1 gap-1">
        {[
          { v: true as boolean | null, text: yes },
          { v: false as boolean | null, text: no },
          { v: null, text: unknown },
        ].map((o) => (
          <button
            key={String(o.v)}
            type="button"
            aria-label={`${label}: ${o.text}`}
            onClick={() => onChange(o.v)}
            className={`min-h-11 flex-1 border px-1 py-1.5 text-xs ${
              value === o.v
                ? "border-[var(--ink)] bg-[var(--tint)] font-semibold text-[var(--ink)]"
                : "border-[var(--rule)] text-[var(--muted)]"
            }`}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}
