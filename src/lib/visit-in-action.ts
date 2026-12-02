import type { VisitOptions, VoidRouter } from "void/pages-client";
import type { Href } from "void/routes";

import { documentLoadFor, loadDocument } from "./chunk-load-error";

/**
 * Action (`startTransition` に渡す非同期関数) の中から遷移し、遷移先の page data が揃うまで待つ。Void docs
 * 「React navigation completion」の形で `resolveOn: "data"` を渡す。渡さずに await すると、Action と遷移の commit が
 * 互いを待ち、pending のまま止まる。
 *
 * visit の reject は Action の reject にしない (ADR-0016)。`console.error` に残し、行き先の文書を開く。Action の reject
 * を任せられる error boundary は、部品の置き場所によっては無い。理由と実測は `docs/guides/auth.md`
 * 「Action の中で遷移を待つ理由」にある。ページの chunk が読めないときは `ChunkLoadErrorRecovery` も同じ行き先の文書を開く
 */
export async function visitInAction(
  router: Pick<VoidRouter, "visit">,
  url: Href,
  options?: Omit<VisitOptions, "resolveOn">,
): Promise<void> {
  try {
    await router.visit(url, { ...options, resolveOn: "data" });
  } catch (error) {
    console.error("[visitInAction] visit failed", { url, error });
    const current = new URL(window.location.href);
    const load = documentLoadFor(new URL(url, current), current);
    if (load) {
      loadDocument(load);
    }
  }
}
