import { describe, expect, it } from "vitest";
import { createLatestRequestGate } from "@/lib/latestRequest";

describe("createLatestRequestGate", () => {
  it("only the most recently started request is latest", () => {
    const gate = createLatestRequestGate();
    const first = gate.next();
    expect(first.isLatest()).toBe(true);
    const second = gate.next();
    expect(first.isLatest()).toBe(false);
    expect(second.isLatest()).toBe(true);
  });

  it("drops a slow earlier response that resolves after the newer one (#70 race)", async () => {
    const gate = createLatestRequestGate();
    const applied: string[] = [];
    const run = async (label: string, ms: number) => {
      const ticket = gate.next();
      await new Promise((r) => setTimeout(r, ms));
      if (ticket.isLatest()) applied.push(label);
    };
    // 元の表示範囲(遅い)→ 共有リンクの移動先(速い)の順に投げる
    await Promise.all([run("stale-initial-view", 30), run("deep-link-destination", 5)]);
    expect(applied).toEqual(["deep-link-destination"]);
  });
});
