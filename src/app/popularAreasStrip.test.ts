import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// #79 — 地図の下の「人気エリア」が折り返して 2 行になると、そのぶん地図が低くなり、
// 表示範囲と件数表示が言語で変わる。1 行（横スクロール）のままであることを固定する。
const src = readFileSync("src/app/[locale]/page.tsx", "utf8");

describe("popular areas strip (#79)", () => {
  it("is a single row with horizontal scroll, not wrapping", () => {
    const ul = src.match(/<ul className="([^"]*)">\s*\{featuredAreas\.map/);
    expect(ul).not.toBeNull();
    const cls = ul![1].split(/\s+/);
    expect(cls).toContain("flex-nowrap");
    expect(cls).toContain("overflow-x-auto");
    expect(cls).not.toContain("flex-wrap");
  });
});
