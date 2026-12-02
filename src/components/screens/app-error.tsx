import { useRouter } from "@void/react";
import { startTransition, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { ErrorBoundary, type FallbackProps } from "react-error-boundary";

import { ActionButton } from "@/components/action/button";
import { FullScreenNotice } from "@/components/parts/centered-card";
import { focusPageHeading } from "@/lib/focus-page-heading";
import { errorPageTitle } from "@/lib/page-title";

/**
 * 本文に出す固定の文言。原因ではなく次に取れる行動だけを伝える
 * (`lib/mutation-error.ts` の `MUTATION_ERROR_FALLBACK_MESSAGE` と対になる意匠)
 */
export const APP_ERROR_MESSAGE = "ページを表示できませんでした。時間をおいて再試行してください。";

/**
 * 全画面のエラー表示 (ADR-0050)。例外の文言は出さない。production の Void は server の例外の中身を client へ渡さず、
 * 開発中の原因は console で追う。Void の dev の overlay は server が返す 500 の HTML に付くもので、境界が受ける client の描画の失敗には出ない。
 *
 * 出している間は `document.title` の前に「エラー: 」を付け、タブと遷移の読み上げ (ADR-0049) にも失敗を出す。
 * 外れたときは、title が付けたときのままなら戻す。再試行や遷移で Void が書き換えていたら、その値を残す。
 * `error` が変わったら付け直す。遷移の先でも失敗すると、この部品は作り直されずに次の `error` を受ける。
 *
 * 出た時点で focus が無ければ見出しへ移す。遷移を伴わない失敗 (操作による再描画の throw) では、
 * 失敗で消えた要素に乗っていた focus が body に落ちて、キーボードの利用者の位置が失われる。
 * 再試行は `ActionButton` の Action で走らせ、決着するまで押せない。`onRetry` の reject は Action に渡さず、console に残す。
 * この部品は境界の fallback なので、Action の reject を受ける境界が上に無く、渡すと React の root ごと外れる
 */
export function AppError({ error, onRetry }: { error: unknown; onRetry: () => Promise<void> }) {
  async function retry() {
    try {
      await onRetry();
    } catch (retryError) {
      console.error("[AppError] 再試行が失敗した", { error: retryError });
    }
  }

  useEffect(() => {
    focusPageHeading(true);
  }, []);

  useEffect(() => {
    const pageTitle = document.title;
    const errorTitle = errorPageTitle(pageTitle);
    document.title = errorTitle;
    return () => {
      if (document.title === errorTitle) {
        document.title = pageTitle;
      }
    };
  }, [error]);

  return (
    <FullScreenNotice title="エラーが発生しました" description={APP_ERROR_MESSAGE}>
      <ActionButton className="w-full" action={retry}>
        再試行
      </ActionButton>
    </FullScreenNotice>
  );
}

/**
 * 再試行は loader を読み直してから境界を戻す。先に戻すと、失敗したときの props のまま描き直して同じ失敗を繰り返し、
 * 読み直した props が届いても境界は戻らない。
 *
 * Action の中で待つので、`resolveOn: "data"` を渡す。既定の commit まで待つと、Action と commit が互いを待って止まる (ADR-0050)。
 * `await` の後の境界の戻しは `startTransition` で包み直す (react.dev「useTransition」の Troubleshooting)。React は進行中の
 * Transition をまとめて commit するので、戻しは読み直した props と一緒に描かれる (同じページの Caveats)。
 * `viewTransition: false` もこの順序を支える。クロスフェードにすると、Void は props の入れ替えを View Transition の callback に
 * 回し、Action の後に描くので、境界が古い props で描き直しうる (推論。ADR-0050 の Consequences)。
 * 見出しへの focus は commit の後に要るので、`AppErrorBoundary` の effect が移す
 */
function AppErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  const router = useRouter();

  async function retry() {
    try {
      await router.refresh({ viewTransition: false, resolveOn: "data" });
    } catch (refreshError) {
      // 読み直せなくても境界は戻し、描き直せるかを試す。描き直しも失敗すれば、この表示に戻る
      console.warn("[AppErrorBoundary] 再読み込みに失敗した", { error: refreshError });
    }
    startTransition(() => {
      resetErrorBoundary();
    });
  }

  return <AppError error={error} onRetry={retry} />;
}

/**
 * 再試行で境界が戻り、子が描かれたあとに見出しへ focus を移す。押した再試行のボタンは境界を戻すと消え、focus は body に
 * 落ちる。描き直しも失敗したときは、`AppError` が自分の見出しへ移す
 */
function FocusHeadingAfterRetry({ retriedRef }: { retriedRef: RefObject<boolean> }) {
  useEffect(() => {
    if (retriedRef.current) {
      retriedRef.current = false;
      focusPageHeading(true);
    }
  }, [retriedRef]);
  return null;
}

/**
 * ページの描画の失敗を全画面のエラー表示で受ける境界 (ADR-0050)。root の layout が `<main>` の中身を包む。
 * Void の React の tree は境界を持たないので、無いと描画の失敗で React の root ごと外れる。
 *
 * 別のページへ移ったら戻す。layout は遷移で作り直されないので、戻さないと失敗の表示が次のページに残る。
 * 受けた例外は React が `console.error` に出す (`createRoot` / `hydrateRoot` の既定の `onCaughtError`。Void は渡さない)
 */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const { path } = useRouter();
  // 再試行で戻ったときだけ立てる。遷移で戻ったときの focus は ADR-0049 の部品が移す
  const retriedRef = useRef(false);
  return (
    <ErrorBoundary
      FallbackComponent={AppErrorFallback}
      resetKeys={[path]}
      onReset={(details) => {
        retriedRef.current = details.reason === "imperative-api";
      }}
    >
      <FocusHeadingAfterRetry retriedRef={retriedRef} />
      {children}
    </ErrorBoundary>
  );
}
