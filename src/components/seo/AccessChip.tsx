import { ACCESS_BADGE_COLORS, type AccessLevel } from "@/types/toilet";

// 利用区分の色付きラベル。label は呼び出し側で i18n から解決して渡す。
// size="sm" は一覧用の小型。
// 角丸ピルにはしない。白文字 on ACCESS_BADGE_COLORS(濃色)で AA を維持する。
// 地図ピン用 ACCESS_COLORS は使わない — それだと白文字でコントラスト不足が再発する。
export function AccessChip({
  level,
  label,
  size = "md",
}: {
  level: AccessLevel | null;
  label: string;
  size?: "sm" | "md";
}) {
  const pad = size === "sm" ? "access-badge-sm" : "access-badge-md";
  if (!level) {
    return (
      <span className={`access-badge ${pad} bg-[var(--tint)] font-medium text-[var(--ink)]`}>
        {label}
      </span>
    );
  }
  return (
    <span
      className={`access-badge access-badge-color ${pad}`}
      style={{ backgroundColor: ACCESS_BADGE_COLORS[level] }}
    >
      {label}
    </span>
  );
}
