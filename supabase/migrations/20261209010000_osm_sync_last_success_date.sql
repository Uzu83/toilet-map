-- 地図メイン画面に出す「データの最終更新日」用の RPC(#74)
-- ⚠️ 本番にはこのファイルを追加しただけでは適用されない。適用は Codex と CI のあとでポチが行う。
--    適用前は RPC が無いので /api/data-updated は null を返し、画面には何も出ない(地図は従来どおり)。
--
-- 返すのは日付 1 つだけ(Asia/Tokyo の暦日)。
--   - 出典: osm_sync_runs のうち status が ok / partial で finished_at があるもの。その最新の finished_at。
--   - toilets.created_at は初回投入日なので使わない。
--   - 件数・県コード・エラー文・カーソル・実行 ID・時刻は返さない。
-- osm_sync_runs 自体は引き続き service_role だけが読める(テーブル権限は変えない)。

create or replace function osm_sync_last_success_date()
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (max(r.finished_at) at time zone 'Asia/Tokyo')::date
  from osm_sync_runs r
  where r.status in ('ok', 'partial')
    and r.finished_at is not null;
$$;

-- 関数は既定で PUBLIC に EXECUTE が付くので、いったん外してから anon / authenticated にだけ付ける。
revoke all on function osm_sync_last_success_date() from public;
grant execute on function osm_sync_last_success_date() to anon, authenticated;
