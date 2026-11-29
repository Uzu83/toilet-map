"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  FEEDBACK_KINDS,
  submitFeedback,
  type ToiletFeedbackKind,
} from "@/lib/feedback/client";
import { CONTACT_FORM_URL } from "@/lib/contact";

export function FeedbackForm() {
  const t = useTranslations("contact");
  const [kind, setKind] = useState<ToiletFeedbackKind>("bug");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const disabled = busy || sent;

  const mapError = (code: string): string => {
    if (code === "empty") return t("errorEmpty");
    if (code === "unavailable" || code === "network") return t("errorSend");
    return code;
  };

  const onSubmit = async () => {
    setBusy(true);
    setError(null);
    setFallbackUrl(null);
    try {
      const result = await submitFeedback({ kind, message });
      if (result.ok) {
        setSent(true);
        return;
      }
      setError(mapError(result.error));
      if (result.fallbackUrl) setFallbackUrl(result.fallbackUrl);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <p
        role="status"
        className="border border-[var(--rule)] px-3 py-3 text-sm text-[var(--ink)]"
      >
        {t("success")}
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void onSubmit();
      }}
    >
      <p className="site-note">{t("privacyNote")}</p>

      <label className="block text-xs font-medium text-[var(--ink)]">
        {t("kindLabel")}
        <select
          value={kind}
          disabled={disabled}
          onChange={(e) => setKind(e.target.value as ToiletFeedbackKind)}
          className="site-field mt-1"
        >
          {FEEDBACK_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kind.${k}`)}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-xs font-medium text-[var(--ink)]">
        {t("messageLabel")}
        <textarea
          value={message}
          disabled={disabled}
          onChange={(e) => setMessage(e.target.value)}
          rows={5}
          required
          maxLength={2000}
          placeholder={t("messagePlaceholder")}
          className="site-field mt-1"
        />
      </label>

      {error && (
        <div className="flex flex-col gap-2" role="status">
          <p className="text-xs font-semibold text-[var(--ink)]">{error}</p>
          {fallbackUrl && (
            <a
              href={fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="site-btn-secondary h-12 w-full"
            >
              <ExternalLink className="h-4 w-4" />
              {t("openForm")}
            </a>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={disabled || !message.trim()}
        className="site-btn h-12 w-full text-base"
      >
        {busy ? t("sending") : t("submit")}
      </button>

      <p className="site-note">
        {t("formFallbackNote")}{" "}
        <a
          href={CONTACT_FORM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="site-inline-link"
        >
          {t("openForm")}
        </a>
      </p>
    </form>
  );
}
