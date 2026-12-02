/**
 * 連続して投げる非同期リクエストのうち「最後に始めたもの」だけを有効にする番号札。
 *
 * WHY(#70): 地図は表示範囲が変わるたびに /api/toilets?bbox= を取り直すが、応答は投げた順に返るとは
 *   限らない。前の表示範囲(保存済みビューや博多駅)の遅い応答が後から届くと、移動先の結果や
 *   共有リンクのピンを上書きし、ピンが消えたり Loading が早く消えたりしていた。
 *   応答を反映する前に isLatest() を見て、古い応答は捨てる。
 */
export function createLatestRequestGate() {
  let latest = 0;
  return {
    next() {
      const id = ++latest;
      return { isLatest: () => id === latest };
    },
  };
}
