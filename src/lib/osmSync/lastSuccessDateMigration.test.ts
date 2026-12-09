import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILE = "supabase/migrations/20261209010000_osm_sync_last_success_date.sql";
const sql = readFileSync(FILE, "utf8");

describe(FILE, () => {
  it("returns only the latest ok/partial finished_at as a JST calendar date", () => {
    expect(sql).toContain("returns date");
    expect(sql).toContain("(max(r.finished_at) at time zone 'Asia/Tokyo')::date");
    expect(sql).toContain("r.status in ('ok', 'partial')");
    expect(sql).not.toMatch(/from\s+toilets/i);
  });

  it("is security definer with fixed search_path, and anon/authenticated get EXECUTE only", () => {
    expect(sql).toMatch(/security definer\s+set search_path = public/);
    expect(sql).toContain("revoke all on function osm_sync_last_success_date() from public");
    expect(sql).toContain("grant execute on function osm_sync_last_success_date() to anon, authenticated");
    expect(sql).not.toMatch(/grant\s+(select|insert|update|delete)[^;]*osm_sync_runs/i);
  });
});
