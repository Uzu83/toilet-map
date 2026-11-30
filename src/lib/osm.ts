// OpenStreetMap Overpass API ラッパー
// Overpass はパブリックインスタンスを利用。
// 手動シード（scripts/seed-osm.ts）と週次同期（src/lib/osmSync）の両方が使う。
// 公開ミラーを順番にフォールバック(レート制限・UA ブロック対策)
//
// #F6 — Overpass timeout の設定根拠:
//   公式ミラー(overpass-api.de 等)は連続リクエストや大きな空間クエリで一時 ban をかける。
//   timeout は「Overpass サーバー側の最大処理時間」の宣言であり、DB ロック解放のヒントになる。
//   大きいほど大規模クエリを完走させやすいが、スロット消費が長くなるため適切に使い分ける:
//     90 s  — bbox 単体の推定施設(カテゴリ別、狭域)
//     120 s — bbox 単体のトイレ(全 type、ミラー先が遅いケースを考慮して余裕を持たせる)
//     180 s — 都道府県全域クエリ(ISO3166-2 境界使用、広域のため大きめに設定)
//   これらは経験的な推奨値であり、ミラーのキャパシティ次第で変わる可能性がある。

import { usableToiletName } from "@/lib/toiletName";

// #68 — 先頭は ovp.dresel.systems のアジア版（Geofabrik のアジア抽出、日本を含む、毎日更新、
//   API キー不要、1 IP あたり同時 4 クエリまで）。2026-12-01 の実測で、鳥取の県全体クエリが
//   約 3 秒で返ったのはここだけだった。overpass-api.de は過負荷で、識別できる User-Agent を求める。
//   overpass.kumi.systems は overpass.private.coffee の旧名（OSM Wiki）で、実測では接続後 45 秒
//   無応答だったため外した。private.coffee は最後の予備（実測時のデータ時刻は 2026-07-24 で古い）。
const OVERPASS_ENDPOINTS = [
  "https://ovp.dresel.systems/api-as/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

// 公開ミラーの利用条件どおり、アプリを識別できる User-Agent を毎回付ける。
// 連絡先はリポジトリの URL だけにする（メールアドレスは載せない）。
export const OVERPASS_USER_AGENT = "LooMap/1.0 (+https://github.com/Uzu83/toilet-map)";

export type OsmToiletNode = {
  osmId: number;
  lat: number;
  lng: number;
  name: string | null;
  hasWashlet: boolean | null;
  hasPaper: boolean | null;
  hasSoap: boolean | null;
  hasDiaperTable: boolean | null;
  isUniversal: boolean | null;
  openingHours: string | null;
  source: "osm" | "inferred";
  inferredAccess: "open" | "ask" | "permission" | null;
};

// 推定青ピン候補: 漏らすUXを起こさない確実な施設のみ
// (コンビニ・ファストフードは customer-only 慣例の例外多発のため対象外)
export type InferredCategory = {
  key: string;
  label: string;
  // Overpass クエリの本体(node|way|relation を全部対象)
  selectors: string[];
  inferredAccess: "open" | "ask" | "permission";
  // ピンの代表名にどの tag を使うか(優先順)
  nameKeys: string[];
};

export const INFERRED_CATEGORIES: InferredCategory[] = [
  {
    key: "station",
    label: "駅",
    selectors: ['["railway"="station"]', '["public_transport"="station"]'],
    inferredAccess: "open",
    nameKeys: ["name:ja", "name"],
  },
  {
    key: "mall",
    label: "ショッピングモール・百貨店",
    selectors: ['["shop"="mall"]', '["shop"="department_store"]'],
    inferredAccess: "open",
    nameKeys: ["name:ja", "name"],
  },
  {
    key: "civic",
    label: "公民館・図書館・市民施設",
    selectors: [
      '["amenity"="community_centre"]',
      '["amenity"="library"]',
      '["amenity"="townhall"]',
    ],
    inferredAccess: "open",
    nameKeys: ["name:ja", "name"],
  },
  {
    key: "tourism",
    label: "観光案内所",
    selectors: ['["tourism"="information"]["information"="office"]'],
    inferredAccess: "open",
    nameKeys: ["name:ja", "name"],
  },
];

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number }; // way / relation の代表座標
  tags?: Record<string, string>;
};

// #12 — osm_id オフセット方式の根拠:
//   OSM のノード/ウェイ/リレーションは各型内でユニークだが型をまたいで id が重複する。
//   DB の `toilets.osm_id` は upsert の conflict key のため、型が違っても同じ id だと
//   誤って上書きされる(例: node 12345 と way 12345 を別エントリとして保持できない)。
//   オフセットで型ごとに数値空間を分離して衝突を防ぐ:
//     node:     [0,       1e12)  — そのまま
//     way:      [1e12,    2e12)  — + 1_000_000_000_000
//     relation: [2e12,    3e12)  — + 2_000_000_000_000
//   OSM の実 id は 2026 年時点で way が ~10億、relation が ~1億程度なので
//   1e12 オフセットで重複しない(node も同様に ~10億程度)。
//   範囲が将来溢れる可能性はほぼないが、万一に備えてここを唯一の定義箇所にして変更を一箇所で吸収する。
function osmIdPrefix(type: OverpassElement["type"]): number {
  if (type === "way") return 1_000_000_000_000;
  if (type === "relation") return 2_000_000_000_000;
  return 0; // node
}

// #12 + #23 — 推定青ピンの共通マッピング(Prefecture / Bbox の 2 つの inferred 関数で使う)。
// wheelchair は三値: yes=true, no=false, それ以外/未指定=null。
// #23 修正前は tags.wheelchair==="yes" ? true : null の 2-way だったため、
//   明示的に "no" とタグされた施設(例: バリアフリー非対応の市民会館)が null になり
//   「情報なし」扱いになっていた。"no" を false に落とすことで実態通り「対応不可」として記録する。
function mapInferredElements(
  elements: OverpassElement[],
  cat: InferredCategory,
): OsmToiletNode[] {
  const result: OsmToiletNode[] = [];
  for (const el of elements) {
    const coords = elementCoords(el);
    if (!coords) continue;
    const tags = el.tags ?? {};
    const wc = tags.wheelchair;
    result.push({
      osmId: osmIdPrefix(el.type) + el.id,
      lat: coords.lat,
      lng: coords.lng,
      // 名前が無い/不正なら null。`(駅)` を埋め込まない(表示側 sanitizer と二重で防ぐ)。
      name: pickName(tags, cat.nameKeys),
      hasWashlet: null,
      hasPaper: null,
      hasSoap: null,
      hasDiaperTable: null,
      // three-way: yes→true, no→false, 未定義/その他→null
      isUniversal: wc === "yes" ? true : wc === "no" ? false : null,
      openingHours: tags["opening_hours"] ?? null,
      source: "inferred",
      inferredAccess: cat.inferredAccess,
    });
  }
  return result;
}

function tagBool(tags: Record<string, string> | undefined, key: string): boolean | null {
  const v = tags?.[key];
  if (v == null) return null;
  if (["yes", "1", "true"].includes(v)) return true;
  if (["no", "0", "false"].includes(v)) return false;
  return null;
}

export type OverpassQueryOptions = {
  // Overpass サーバー側の [timeout:N]。省略時は呼び出し元の従来値。
  timeoutSec?: number;
  signal?: AbortSignal;
  // 最初に試すミラーの位置（OVERPASS_ENDPOINTS の添字、範囲外は循環）。省略時は 0。
  // 週次同期は再試行ごとにずらす。先頭のミラーがクライアント側の中断まで応答しないとき、
  // 同じミラーだけを叩き続けて残りの健全なミラーに届かなくなるのを防ぐ。
  startEndpoint?: number;
  // [south, west, north, east]。都道府県エリアとの交差に使う。
  bbox?: [number, number, number, number];
};

function clampOverpassTimeout(timeoutSec: number | undefined, fallback: number): number {
  if (timeoutSec == null || !Number.isFinite(timeoutSec)) return fallback;
  return Math.min(180, Math.max(5, Math.round(timeoutSec)));
}

function overpassBBox(bbox: [number, number, number, number] | undefined): string {
  if (!bbox) return "";
  const [south, west, north, east] = bbox;
  if (![south, west, north, east].every((n) => Number.isFinite(n))) {
    throw new Error("invalid bbox");
  }
  if (!(south < north) || !(west < east) || south < -90 || north > 90 || west < -180 || east > 180) {
    throw new Error("invalid bbox");
  }
  const fmt = (n: number) => n.toFixed(6);
  return `(${fmt(south)},${fmt(west)},${fmt(north)},${fmt(east)})`;
}

export function overpassRemarkError(remark: string | undefined): string | null {
  if (!remark) return null;
  if (/error|timed out|timeout/i.test(remark)) return remark;
  return null;
}

// 先頭を start 番目にして、残りを順に並べ直す。start は負数や範囲外でも循環させる。
export function rotatedEndpoints(start = 0): string[] {
  const len = OVERPASS_ENDPOINTS.length;
  const offset = Number.isFinite(start) ? ((Math.trunc(start) % len) + len) % len : 0;
  return [...OVERPASS_ENDPOINTS.slice(offset), ...OVERPASS_ENDPOINTS.slice(0, offset)];
}

async function postOverpass(
  query: string,
  signal?: AbortSignal,
  startEndpoint = 0,
): Promise<{ elements: OverpassElement[] }> {
  const errors: string[] = [];
  for (const endpoint of rotatedEndpoints(startEndpoint)) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
          "user-agent": OVERPASS_USER_AGENT,
        },
        body: `data=${encodeURIComponent(query)}`,
        signal,
      });
      if (!res.ok) {
        const text = await res.text();
        errors.push(`${endpoint} -> ${res.status}: ${text.slice(0, 200)}`);
        continue;
      }
      const json = (await res.json()) as { elements?: OverpassElement[]; remark?: string };
      // 時間切れは HTTP 200 + remark で返ることがある。空の elements を成功扱いすると
      // その県を「トイレ 0 件」として飛ばしてしまう。
      const remarkError = overpassRemarkError(json.remark);
      if (remarkError) {
        errors.push(`${endpoint} -> ${remarkError.slice(0, 200)}`);
        continue;
      }
      return { elements: json.elements ?? [] };
    } catch (err) {
      const aborted = signal?.aborted || (err instanceof Error && err.name === "AbortError");
      if (aborted) {
        // 呼び出し側の中断（週次同期なら 1 回あたり 15 秒）は、その試行の残り時間が
        // 尽きたという意味なので、ここで打ち切る。次のミラーへは呼び出し側が
        // startEndpoint をずらした再試行で進む。
        errors.push(`${endpoint} -> timeout`);
        break;
      }
      errors.push(`${endpoint} -> ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`Overpass API 全ミラー失敗:\n${errors.join("\n")}`);
}

function pickName(tags: Record<string, string>, keys: string[]): string | null {
  for (const k of keys) {
    const usable = usableToiletName(tags[k]);
    if (usable) return usable;
  }
  return null;
}

function elementCoords(el: OverpassElement): { lat: number; lng: number } | null {
  if (typeof el.lat === "number" && typeof el.lon === "number") {
    return { lat: el.lat, lng: el.lon };
  }
  if (el.center) return { lat: el.center.lat, lng: el.center.lon };
  return null;
}

function mapToiletElements(elements: OverpassElement[]): OsmToiletNode[] {
  return elements
    .filter((el) => el.type === "node" || el.center)
    .map((el): OsmToiletNode | null => {
      const coords = elementCoords(el);
      if (!coords) return null;
      const tags = el.tags ?? {};
      const wheelchair = tags.wheelchair;
      return {
        osmId: osmIdPrefix(el.type) + el.id, // #12 — 共通ヘルパに集約
        lat: coords.lat,
        lng: coords.lng,
        name: pickName(tags, ["name:ja", "name"]),
        hasWashlet: tagBool(tags, "toilets:washbasin") ?? tagBool(tags, "washlet"),
        hasPaper: tagBool(tags, "toilets:paper_supplied"),
        hasSoap: tagBool(tags, "toilets:hand_washing") ?? tagBool(tags, "soap"),
        hasDiaperTable:
          tagBool(tags, "changing_table") ?? tagBool(tags, "diaper"),
        isUniversal:
          wheelchair === "yes" ? true : wheelchair === "no" ? false : null,
        openingHours: tags["opening_hours"] ?? null,
        source: "osm",
        inferredAccess: null,
      };
    })
    .filter((n): n is OsmToiletNode => n !== null);
}

export async function fetchToiletsInBbox(
  bbox: [number, number, number, number]
): Promise<OsmToiletNode[]> {
  const [s, w, n, e] = bbox;
  // #22 — node 単体では「トイレとして登録されたビル(way)や関係(relation)」が取れない。
  //   --bbox / --region シードでは node しか拾えず、way/relation の公衆トイレが無音で欠落していた。
  //   fetchToiletsInPrefecture と同様に node+way+relation を union してから `out center` で
  //   座標を取る。`out center` が必須なのは way/relation がノード座標を持たず center を
  //   Overpass に計算させる必要があるため。mapToiletElements は el.center を既にハンドルする。
  const query = `[out:json][timeout:120];(
  node["amenity"="toilets"](${s},${w},${n},${e});
  way["amenity"="toilets"](${s},${w},${n},${e});
  relation["amenity"="toilets"](${s},${w},${n},${e});
);
out center;`;
  const json = await postOverpass(query);
  return mapToiletElements(json.elements);
}

// ISO 3166-2:JP コード(例: "JP-13")の都道府県境界内の amenity=toilets を取得。
// node / way / relation すべて対象、way/relation は center 座標で代表点を取る。
export async function fetchToiletsInPrefecture(
  iso3166_2: string,
  options?: OverpassQueryOptions,
): Promise<OsmToiletNode[]> {
  // クエリ文字列へ埋める値は、県コードの形と数値化した bbox / timeout だけにする。
  if (!/^JP-\d{2}$/.test(iso3166_2)) {
    throw new Error("invalid prefecture code");
  }
  const timeout = clampOverpassTimeout(options?.timeoutSec, 180);
  const box = overpassBBox(options?.bbox);
  const query = `[out:json][timeout:${timeout}];
area["ISO3166-2"="${iso3166_2}"]->.a;
(
  node["amenity"="toilets"](area.a)${box};
  way["amenity"="toilets"](area.a)${box};
  relation["amenity"="toilets"](area.a)${box};
);
out center;`;
  const json = await postOverpass(query, options?.signal, options?.startEndpoint);
  return mapToiletElements(json.elements);
}

export async function fetchInferredFacilitiesInPrefecture(
  iso3166_2: string
): Promise<OsmToiletNode[]> {
  const all: OsmToiletNode[] = [];
  for (const cat of INFERRED_CATEGORIES) {
    const selectorQueries = cat.selectors.flatMap((sel) => [
      `node${sel}(area.a)`,
      `way${sel}(area.a)`,
      `relation${sel}(area.a)`,
    ]);
    const query = `[out:json][timeout:180];
area["ISO3166-2"="${iso3166_2}"]->.a;
(${selectorQueries.join(";")};);
out center;`;
    const json = await postOverpass(query);
    // #12 + #23 — 共通 mapInferredElements で wheelchair 三値化込みで変換
    all.push(...mapInferredElements(json.elements, cat));
  }
  return all;
}

export async function fetchInferredFacilities(
  bbox: [number, number, number, number]
): Promise<OsmToiletNode[]> {
  const [s, w, n, e] = bbox;
  const all: OsmToiletNode[] = [];
  for (const cat of INFERRED_CATEGORIES) {
    const selectorQueries = cat.selectors.flatMap((sel) => [
      `node${sel}(${s},${w},${n},${e})`,
      `way${sel}(${s},${w},${n},${e})`,
      `relation${sel}(${s},${w},${n},${e})`,
    ]);
    // #F6 — timeout:90 は bbox(狭域)クエリ向け設定(ファイル先頭コメント参照)
    const query = `[out:json][timeout:90];(${selectorQueries.join(";")};);out center;`;
    const json = await postOverpass(query);
    // #12 + #23 — 共通 mapInferredElements で osmIdPrefix + wheelchair 三値化込みで変換。
    // 同座標の重複(amenity=toilets と駅の代表点が同じ等)はそのまま入れて DB の osm_id でユニーク制御。
    all.push(...mapInferredElements(json.elements, cat));
  }
  return all;
}
