/**
 * データの最終更新日(#74)。出典は osm_sync_last_success_date() RPC(osm_sync_runs の
 * status ok / partial の最新 finished_at を Asia/Tokyo の暦日にしたもの)。
 * 取れないときは null を返し、画面には出さない。
 */

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** RPC / API の値を "YYYY-MM-DD" に正規化する。日付として不正なら null。 */
export function normalizeYmd(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = YMD_RE.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return value;
}

/**
 * "YYYY-MM-DD" をロケールの日付表記にする(ja: 2026年12月1日、en: December 1, 2026)。
 * 値はすでに Asia/Tokyo の暦日なので、UTC 正午として扱い timeZone: UTC で整形して日付がずれないようにする。
 */
export function formatDataUpdatedDate(ymd: string, locale: string): string | null {
  const v = normalizeYmd(ymd);
  if (!v) return null;
  const [y, mo, d] = v.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, mo - 1, d, 12)));
}
