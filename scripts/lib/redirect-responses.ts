/**
 * 1 つの要求に求める応答。`method` が無ければ GET で、違反の報告は path だけで名指す。
 * `location` は origin を除いた行き先で、無ければ `location` を見ない
 */
export interface ExpectedResponse {
  readonly method?: "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  readonly status: number;
  readonly location?: string;
}

/** 実際の応答から判定に使う 2 つ。`location` はヘッダが無ければ `null` */
export interface ObservedResponse {
  readonly status: number;
  readonly location: string | null;
}

/**
 * 期待した status と行き先で応答したかを突き合わせ、違反を人が読める形で返す。
 * 行き先は、期待と実際の両方を要求の URL に対して解決した URL で比べる (相対の `Location` は要求の URL を基準に
 * 解決される。RFC 9110 の 10.2.2)。相対の行き先と絶対の行き先は、同じ URL を指せば違反にしない。query の混ざった
 * 行き先と、別のページや別の origin を指す行き先は違反になる。
 * status が違う応答は、行き先を比べない。
 *
 * 突き合わせが空のときは throw する。空を許すと「1 件も検査していない」状態が違反ゼロと見分けられなくなる。
 *
 * @param origin 応答した server の origin (`http://127.0.0.1:<port>`)
 * @param checks 期待と実際の組。1 件以上が要る
 */
export function findRedirectViolations(
  origin: string,
  checks: readonly { readonly expected: ExpectedResponse; readonly actual: ObservedResponse }[],
): string[] {
  if (checks.length === 0) {
    throw new Error("findRedirectViolations: 突き合わせる応答が空です");
  }

  const violations: string[] = [];
  for (const { expected, actual } of checks) {
    const target =
      expected.method === undefined ? expected.path : `${expected.method} ${expected.path}`;
    if (actual.status !== expected.status) {
      violations.push(
        `${target}: status が ${actual.status.toString()} で、${expected.status.toString()} ではない`,
      );
      continue;
    }
    if (expected.location === undefined) continue;
    const requestUrl = new URL(expected.path, origin);
    const location = new URL(expected.location, requestUrl).href;
    if (actual.location === null || new URL(actual.location, requestUrl).href !== location) {
      violations.push(
        `${target}: location が ${String(actual.location)} で、${expected.location} ではない`,
      );
    }
  }
  return violations;
}
