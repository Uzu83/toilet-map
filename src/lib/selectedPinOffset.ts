/**
 * スマホ幅で、詳細カード(ボトムシート)や上部の検索バーに隠れた選択ピンを、
 * その間の見える範囲へ出すために地図を縦にずらす量(px)を返す(#75)。
 *
 * 座標系は地図コンテナ基準(上が 0、下が正)。Leaflet の panBy([0, dy]) は
 * dy > 0 で地図の中身を上へ動かす(=ピンが画面上で上がる)ので、
 * 戻り値 = 現在のピン位置 − 目標位置 をそのまま panBy に渡せる。
 */
export type PinOffsetInput = {
  /** ピンの先端(anchor)の y */
  pinY: number;
  /** 上に重なる UI(検索バーなど)の下端の y。無ければ 0 */
  topInset: number;
  /** 下に重なるカードの上端の y。カードが無ければ地図の高さ */
  visibleBottom: number;
  /** ピンの先端から上端までの高さ */
  pinHeight: number;
  /** 見える範囲の上下に取る余白 */
  gap?: number;
};

export function pinPanOffsetY({
  pinY,
  topInset,
  visibleBottom,
  pinHeight,
  gap = 8,
}: PinOffsetInput): number {
  // ピン全体が入る anchor の範囲: 上端 topInset+pinHeight+gap 〜 先端 visibleBottom−gap
  const minY = topInset + pinHeight + gap;
  const maxY = visibleBottom - gap;
  if (minY > maxY) {
    // 見える範囲がピンより狭いときは、見える範囲の中央に先端を置く
    const target = (topInset + visibleBottom) / 2;
    return Math.round(pinY) - Math.round(target);
  }
  if (pinY >= minY && pinY <= maxY) return 0;
  return Math.round(pinY) - Math.round((minY + maxY) / 2);
}
