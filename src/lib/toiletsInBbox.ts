// 地図の bbox 取得。toilets_in_bbox RPC は `order by id limit result_limit` で、
// PostgREST の 1 レスポンス上限は 1000 行。広い範囲(例: zoom 9 の北海道、約 4,000 件)を
// 1 回で取ると先頭の id だけが返り、地図のクラスター件数が範囲と合わなくなる(#72)。
// 新しい RPC は足さず、上限に達した区画だけ 4 分割して既存 RPC を呼び直す。

export const TOILETS_IN_BBOX_LIMIT = 1000;
export const TOILETS_IN_BBOX_MAX_DEPTH = 3;

/** API と同じ順: minLng, minLat, maxLng, maxLat */
export type LngLatBbox = [number, number, number, number];

export function splitBboxIntoQuads(bbox: LngLatBbox): [LngLatBbox, LngLatBbox, LngLatBbox, LngLatBbox] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  return [
    [minLng, minLat, midLng, midLat],
    [midLng, minLat, maxLng, midLat],
    [minLng, midLat, midLng, maxLat],
    [midLng, midLat, maxLng, maxLat],
  ];
}

export function canSplitBbox(bbox: LngLatBbox): boolean {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  return midLng > minLng && midLng < maxLng && midLat > minLat && midLat < maxLat;
}

export function dedupeById<T extends { id?: unknown }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const id = row.id == null ? "" : String(row.id);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    out.push(row);
  }
  return out;
}

export type ToiletsInBboxQuery<T> = (bbox: LngLatBbox, limit: number) => Promise<T[]>;

/**
 * bbox 内の行を、RPC 上限に当たった区画だけ 4 分割して集める。
 * 境界上の点は隣り合う区画に重複しうるので、id で一意にする。
 */
export async function collectToiletsInBbox<T extends { id?: unknown }>(
  query: ToiletsInBboxQuery<T>,
  bbox: LngLatBbox,
  options?: { limit?: number; maxDepth?: number },
): Promise<T[]> {
  const limit = options?.limit ?? TOILETS_IN_BBOX_LIMIT;
  const maxDepth = options?.maxDepth ?? TOILETS_IN_BBOX_MAX_DEPTH;

  async function walk(current: LngLatBbox, depth: number): Promise<T[]> {
    const rows = await query(current, limit);
    if (rows.length < limit || depth >= maxDepth || !canSplitBbox(current)) {
      return rows;
    }
    const parts = await Promise.all(splitBboxIntoQuads(current).map((quad) => walk(quad, depth + 1)));
    return dedupeById(parts.flat());
  }

  return walk(bbox, 0);
}
