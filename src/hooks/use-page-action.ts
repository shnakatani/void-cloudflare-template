import type { AnyFormApi } from "@tanstack/react-form";
import { action } from "@void/react";
import type { ActionUrl, ResolveActionBody } from "void/routes";

import { fieldErrorsOf, isAbortError } from "@/lib/action-error";
import { toastMutationError } from "@/lib/mutation-error";
import { setServerFieldError, submitClearingServerFieldErrors } from "@/lib/server-field-errors";

/** `action(url, ...rest)` の `rest`。`params` は動的な page でだけ必須になる (Void の型のまま) */
type ActionRest<U extends ActionUrl> = typeof action<U> extends (
  url: U,
  ...rest: infer Rest
) => unknown
  ? Rest
  : never;

/**
 * `action()` に渡す `method`・`params`・`preserveScroll`。
 *
 * `preserveScroll` は、action が redirect する送信で `true` を渡す (一覧へ戻す保存と削除)。Void は、その場で描き直す送信では
 * scroll を保ち、redirect の先は先頭へ scroll する (Void docs「Actions & Forms」の Scroll after submission)。渡さないと、
 * 画面の下の行から移した focus が画面の外へ出る
 */
type ActionCallOptions<U extends ActionUrl> = Omit<NonNullable<ActionRest<U>[0]>, "data">;

type PageActionCallbacks = {
  /**
   * 成功のあとに走る。返した Promise の決着まで `run` は resolve せず、Transition も続く。
   * ここで throw した失敗は `run` が握らず、console.error に残して reject する。Action の reject として error boundary に届くが、
   * 部品が unmount していれば届かず、console にだけ残る
   */
  onSuccess?: () => void | Promise<void>;
  /** 422 で返ったフィールドのエラー (`{ <field 名>: <文言> }`) を受ける */
  onValidationError?: (errors: Record<string, string>) => void;
};

export type PageActionOptions<U extends ActionUrl> = ActionCallOptions<U> & PageActionCallbacks;

export type PageActionFormOptions<U extends ActionUrl> = ActionCallOptions<U> &
  Pick<PageActionCallbacks, "onSuccess">;

/**
 * Void の page の action を、Action (`startTransition` に渡す非同期関数) から呼ぶ入口。
 *
 * 送るのは Void の `action()` (`@void/react`) で、`run` は送信を await し、結果ごとに次を行う (Void docs「Actions & Forms」の
 * `action()` Helper と Validation Errors)。送信の失敗では reject しない。
 *
 * | `action()` の結果 | `run` |
 * | --- | --- |
 * | 成功 | `onSuccess` を await して `true`。`true` を返すのは新しい props の commit の前 (shell の到着) で、`await run()` の後の処理と `onSuccess` は新しいページの描画より前に走る |
 * | 422 のフィールドのエラー | `onValidationError` に渡して `false`。渡していないときと、エラーが空のときは、警告を残して toast に出す |
 * | それ以外の `ok: false` | 固定の文言の toast に出して `false` |
 * | 取り消し (`AbortError`。送信中の遷移、`router.refresh()`、次の action) | 何も出さずに `false`。Void の `useForm` も同じく握る |
 * | それ以外の throw (401・403・500・502・ネットワーク) | 生の error を警告に残し、toast に出して `false`。401 はログインし直しを案内する文言、ほかは固定の文言 (`curateMutationErrorMessage`) |
 *
 * action の URL には、ページの query を載せない。今のページと同じ path へ送ると、Void がページの query を足して送り、
 * 検証の失敗でも同じ URL のページとして描き直す (Void docs「Actions & Forms」の Query parameters after submission)。
 *
 * redirect の先のページの chunk が読めない送信も、`TypeError` の throw としてここに届き、toast に出る。server は書き込みを
 * 終えているので、`ChunkLoadErrorRecovery` が `vite:preloadError` で action を持つページの path の文書を開き、toast は文書が
 * 替わるまでしか出ない (ADR-0049「chunk の読み込みの失敗」)。
 *
 * 失敗の通知を `run` が持つので、呼び出し側が書き忘れても無通知にならない。
 * throw を error boundary へ渡さないのは、Action の reject は `useTransition` を呼んだ部品から境界へ投げられ、
 * その部品が送信中に unmount すると (閉じたダイアログ、消した行) どこにも出ずに消えるため (2026-11-02 に dev で観測)。
 * toast は unmount の後も出る。取り消しは後から始めた遷移や送信が前の送信を置き換えた結果なので、失敗として知らせない。
 * 取り消した時点で要求がサーバーに届いていなければ、サーバーの action は走らず、操作は黙って起きない (ADR-0017)。
 *
 * TanStack Form から送るときは `usePageActionForm` を使う。
 */
export function usePageAction<U extends ActionUrl>(
  url: U,
  options: PageActionOptions<U>,
): { run: (data: ResolveActionBody<U>) => Promise<boolean> } {
  const { onSuccess, onValidationError, ...callOptions } = options;

  async function run(data: ResolveActionBody<U>): Promise<boolean> {
    // `ActionRest<U>` は U で分かれる条件型で、U が決まらないここでは組んだ値を当てはめられない。値は呼び出し側で
    // `PageActionOptions<U>` と `ResolveActionBody<U>` として検査済み
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 上のコメント
    const rest = [{ ...callOptions, data }] as ActionRest<U>;
    const result = await action(url, ...rest).catch((error: unknown) => {
      if (!isAbortError(error)) {
        toastMutationError(error);
      }
      return null;
    });
    if (result === null) {
      return false;
    }
    if (result.ok) {
      try {
        await onSuccess?.();
      } catch (error) {
        // 部品が unmount していると、この reject は境界にも届かず消える。痕跡を残してから投げ直す
        console.error("[usePageAction] onSuccess failed", { url, error });
        throw error;
      }
      return true;
    }
    // Void の useForm と同じく、フィールドのエラーとして読むのは 422 だけにする
    const fieldErrors = result.error.status === 422 ? fieldErrorsOf(result.error.body) : null;
    if (fieldErrors && Object.keys(fieldErrors).length === 0) {
      // `{ errors: {} }` を field に写すと何も出ないので、フィールドのエラーを持たない失敗と同じく toast に出す
      console.warn("[usePageAction] 422 にフィールドのエラーがありません", {
        url,
        body: result.error.body,
      });
      toastMutationError(result.error);
      return false;
    }
    if (fieldErrors && onValidationError) {
      onValidationError(fieldErrors);
      return false;
    }
    if (fieldErrors) {
      console.warn(
        "[usePageAction] onValidationError の無い action にフィールドのエラーが返りました",
        { url, errors: fieldErrors },
      );
    }
    toastMutationError(result.error);
    return false;
  }

  return { run };
}

/**
 * TanStack Form の form から page の action を送る入口。`usePageAction` の `run` に、422 のフィールドのエラーを
 * form の field に出す処理と、送る前にそのエラーを消す `submit` を足す。
 *
 * ```tsx
 * const form = useAppForm({ defaultValues, onSubmit: async ({ value }) => { await run(v.parse(inputSchema, value)); } });
 * const { run, submit } = usePageActionForm(form, "/items/:id", { method: "PUT", params });
 * <ActionForm submitAction={submit}>...</ActionForm>
 * ```
 *
 * - `run` は form の `onSubmit` で呼ぶ。`onSubmitAsync` などの validator は戻り値を form のエラーとして読むので、
 *   validator の中で呼ぶと、成功の `true` が form のエラーになり `onSubmit` が走らない (form-core 1.33.5 の `normalizeError`)
 * - 422 のエラーは `setServerFieldError` (`src/lib/server-field-errors.ts`) で各 field の `errorMap.onSubmit` に置く
 * - form に無い field 名のエラーは、`setFieldMeta` に渡すと黙って meta ができて何も描かれない。警告を残して toast に出す
 * - `submit` は `submitClearingServerFieldErrors` で、前回の server のエラーを消してから `form.handleSubmit()` を呼ぶ。
 *   消さないと form が二度と送れなくなる理由は、その関数の docstring にある
 * - `run` は失敗でも `false` を返して resolve するので、`onSubmit` も resolve し、form-core は `isSubmitSuccessful` を
 *   `true` にする。form-core が `false` にするのは `onSubmit` が throw したときだけである。
 *   `isSubmitSuccessful` で送信の成否を判断せず、`run` の戻り値を使う
 */
export function usePageActionForm<U extends ActionUrl>(
  form: AnyFormApi,
  url: U,
  options: PageActionFormOptions<U>,
): { run: (data: ResolveActionBody<U>) => Promise<boolean>; submit: () => Promise<void> } {
  const { run } = usePageAction(url, {
    ...options,
    onValidationError: (errors) => {
      for (const [name, message] of Object.entries(errors)) {
        if (form.getFieldMeta(name) === undefined) {
          console.warn("[usePageActionForm] form に無い field のエラーが返りました", {
            url,
            name,
            message,
          });
          toastMutationError(new Error(message));
          continue;
        }
        setServerFieldError(form, name, message);
      }
    },
  });

  return { run, submit: () => submitClearingServerFieldErrors(form) };
}
