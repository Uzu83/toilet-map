/**
 * 選択中(または最後に選んだ)施設を、クラスタに入れる一覧から分ける(#75)。
 *
 * WHY: ズーム 16 以下では近いピンが丸い「件数」にまとめられる。選択ピンもクラスタ用レイヤーに
 *   入れていると、混んだ場所ではまとめ表示に取り込まれ、カードを閉じた後に選択中の印
 *   (大きさ・白縁・リング)が見えなくなる。選択ピンはクラスタに入れず、地図に直接置く。
 */
export function splitSelectedToilet<T extends { id: string }>(
  toilets: T[],
  selectedId: string | null,
): { clustered: T[]; selected: T | null } {
  if (!selectedId) return { clustered: toilets, selected: null };
  let selected: T | null = null;
  const clustered: T[] = [];
  for (const t of toilets) {
    if (t.id === selectedId && !selected) selected = t;
    else clustered.push(t);
  }
  return { clustered, selected };
}
