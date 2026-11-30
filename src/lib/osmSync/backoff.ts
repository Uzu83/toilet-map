// attempt は 0 始まり。初回は待たない。2 回目 500ms、3 回目 1000ms、以降倍々で 8 秒まで。
export function backoffDelayMs(attempt: number): number {
  if (!Number.isFinite(attempt) || attempt <= 0) return 0;
  const shift = Math.min(Math.floor(attempt) - 1, 16);
  return Math.min(8_000, 500 * 2 ** shift);
}

// サーバーが「クエリが大きすぎる」と返したか（HTTP 200 + remark の
// 「runtime error: Query timed out ...」や「out of memory」）。これだけを bbox 分割の対象にする。
// クライアント側の中断、504、429、接続エラーはミラーの不調なので分割せず、別のミラーで再試行し、
// それでもダメなら失敗回数に数える。不調を分割扱いにすると、障害の間にタイルを掘り下げて
// 深さ上限で飛ばしてしまい、1 件も取らないまま県を進めてしまう（#68）。
export function isOverpassQueryTimeout(message: string): boolean {
  return /query timed out|out of memory/i.test(message);
}
