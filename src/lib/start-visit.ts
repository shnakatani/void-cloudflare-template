import type { VisitOptions, VoidRouter } from "void/pages-client";

import { toastMutationError } from "./mutation-error";

/**
 * Action の外 (イベントのハンドラ、debounce の callback) から、待たずに遷移を始める。visit の Promise を待たずに返し、
 * reject は toast に出す。待たない Promise は、lint の `promise/catch-or-return` が catch を求める。
 *
 * Action の中では使わない。Action の中の遷移は `await router.visit(url, { resolveOn: "data" })` で待つ。待たずに返すと、
 * Action の pending が遷移先の data より先に解ける (`docs/guides/auth.md`「Action の中で遷移を待つ形」)
 */
export function startVisit(
  router: Pick<VoidRouter, "visit">,
  url: string,
  options?: VisitOptions,
): void {
  router.visit(url, options).catch((error: unknown) => {
    toastMutationError(error);
  });
}
