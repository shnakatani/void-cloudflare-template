/**
 * Void がアプリのコードを読む、`src/` の外の規約のディレクトリ (Void の docs `reference/structure.md`)。
 * `durable-objects/` は `void.config.ts` の `sourceDir` にかかわらずルートの直下に置く
 * (Void 1.4.0 の `packages/void/src/durable/scan.ts`)。
 *
 * 規約のディレクトリにはテストを置かない。Void がページや route として読む (Void の docs `guide/testing.md`)。
 * テストは {@link APP_TEST_ROOTS} に置く。
 *
 * `src/**` に絞った lint の override と coverage は {@link VOID_SOURCE_GLOBS} で、同じ範囲をこれらのディレクトリへ
 * 広げる。広げ忘れると、ここに置いたコードだけが規則と coverage から無言で外れる。
 *
 * 次の箇所はこの一覧を読めず、字面で持つ。ディレクトリを足したら、そちらにも足す。
 * - `scripts/checks/integrity/lint-config.test.ts` の期待値と `SOURCE_ROOTS`
 * - `.claude/rules/` の `paths` (`testing.md` を除く)
 * - `src/styles.css` の `@source`
 * - `tsconfig.worker.json` の `include` (ディレクトリごとに `.ts` と `.tsx`。`pages/` は `*.server.ts` と `*.server.tsx` だけを持つ。
 *   `tests/` の下に写したディレクトリも `.ts` と `.tsx` を持ち、`tests/pages/` だけは `tsconfig.app.json` が持つ)
 * - ADR-0047 の実行環境の表
 */
export const VOID_SOURCE_DIRS = [
  "pages",
  "routes",
  "middleware",
  "crons",
  "queues",
  "db",
  "email",
  "durable-objects",
] as const;

/** {@link VOID_SOURCE_DIRS} の中のすべてのファイルに当たる glob */
export const VOID_SOURCE_GLOBS = VOID_SOURCE_DIRS.map((dir) => `${dir}/**`);

/**
 * アプリのテストを置くディレクトリ。単体テストとブラウザテストはここから集める。`src/` のコードのテストはコードの隣に、
 * 規約のディレクトリのコードのテストは `tests/` の下に規約のディレクトリの構造を写して置く (`tests/pages/index.test.tsx`)
 */
export const APP_TEST_ROOTS = ["src", "tests"] as const;
