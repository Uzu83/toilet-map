import { NextResponse } from "next/server";
import { normalizeYmd } from "@/lib/dataUpdatedDate";
import { getServerSupabasePublishable } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// GET /api/data-updated — データの最終更新日(#74)。返すのは { date: "YYYY-MM-DD" | null } だけ。
// 同期ログの詳細(件数・県コード・エラー文・カーソル・実行 ID)は RPC 自体が返さない。
// RPC が無い(マイグレーション未適用)・失敗したときは date: null。画面は何も出さない。
export async function GET() {
  let date: string | null = null;
  try {
    const supabase = getServerSupabasePublishable();
    const { data, error } = await supabase.rpc("osm_sync_last_success_date");
    if (!error) date = normalizeYmd(data);
  } catch {
    date = null;
  }
  return NextResponse.json(
    { date },
    // 週次同期なので 1 時間の CDN キャッシュで十分。失敗(null)は長く残さない。
    { headers: { "Cache-Control": date ? "public, s-maxage=3600, stale-while-revalidate=86400" : "no-store" } },
  );
}
