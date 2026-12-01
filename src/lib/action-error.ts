import { getValidationErrors } from "@void/react";

/**
 * 後から始めた遷移や送信が、commit 前の送信を取り消したときの reject (ADR-0017)。`fetch` の abort と同じ `DOMException`。
 * Void の同じ判定 (`isAbortError`) は `@void/react` が export しないので、ここに持つ
 */
export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
  );
}

/**
 * 422 の body からフィールドのエラー (`{ <field 名>: <文言> }`) を取り出す。形が違えば `null`。
 * Void の `getValidationErrors` は `errors` が配列でない object なら値を見ずに返すが、文言でない値は field に描けないので、
 * 値まで文字列であることを確かめる
 */
export function fieldErrorsOf(body: unknown): Record<string, string> | null {
  const errors: unknown = getValidationErrors(body);
  if (typeof errors !== "object" || errors === null) {
    return null;
  }
  const fieldErrors: Record<string, string> = {};
  for (const [name, message] of Object.entries(errors)) {
    if (typeof message !== "string") {
      return null;
    }
    fieldErrors[name] = message;
  }
  return fieldErrors;
}
