import { describe, expect, it } from "vitest";
import { pinPanOffsetY } from "@/lib/selectedPinOffset";

// 390×844・英語(ガイド既定オープン)の実測値: 地図 526px、検索バー下端 108px、カード上端 113px、
// ピン先端は地図中央 263px。選択ピンは先端から上に約 62px。
const PHONE_EN = { topInset: 108, visibleBottom: 113, pinHeight: 62 };

describe("pinPanOffsetY (#75)", () => {
  it("does nothing when the pin is already fully inside the visible band", () => {
    expect(pinPanOffsetY({ pinY: 200, topInset: 108, visibleBottom: 320, pinHeight: 62 })).toBe(0);
  });

  it("moves the map up when the pin sits behind the card", () => {
    // ピン先端 330px がカード(上端 326px)の裏にある想定
    const dy = pinPanOffsetY({ pinY: 330, topInset: 108, visibleBottom: 326, pinHeight: 62 });
    expect(dy).toBeGreaterThan(0); // 中身を上へ = ピンが上がる
    const after = 330 - dy;
    expect(after - 62).toBeGreaterThanOrEqual(108); // 上端が検索バーより下
    expect(after).toBeLessThanOrEqual(326); // 先端がカードより上
  });

  it("falls back to putting the tip above the card when the band is narrower than the pin", () => {
    const dy = pinPanOffsetY({ pinY: 263, ...PHONE_EN });
    expect(263 - dy).toBe(Math.round((108 + 113) / 2));
  });

  it("moves the map down when the pin is hidden under the top search bar", () => {
    const dy = pinPanOffsetY({ pinY: 120, topInset: 108, visibleBottom: 400, pinHeight: 62 });
    expect(dy).toBeLessThan(0);
    expect(120 - dy - 62).toBeGreaterThanOrEqual(108);
  });
});
