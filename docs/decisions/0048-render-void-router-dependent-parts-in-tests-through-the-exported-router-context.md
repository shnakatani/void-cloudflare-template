# ADR-0048: Void のページの context に依存する部品は、export された router・navigation・shared の context を通して story とブラウザテストで描く

- Status: Accepted
- Date: 2026-12-02

## Context

この ADR は、`Link`・`useRouter`・`useNavigation`・`useShared` のように Void のページの context を読む部品を、story とブラウザテストでどう描くかを決める。2026-11-01 時点 (Void 1.4.0) の記録では、これらの部品は `RouterContext` と `NavigationContext` の値が無いと、遷移を起こせず、現在の path も読めなかった。`useShared` は `SharedContext` の値が無いと throw していた。

2026-11-01 に Void 1.4.0 の `node_modules/void/docs/` と `node_modules/@void/react/dist/index.d.mts` を読んだ結果は、次のとおりだった。日付と版を書いた行は、その日にその版を読んだ結果である。

| 観点                                                              | 結果                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 公式のテストの手順                                                | React の部品をテストする節は docs に無い。`void/package.json` の exports で testing の名前を持つ entry は `void/email/testing` だけ                                                                                                                                       |
| `RouterContext`・`NavigationContext`・`SharedContext` の export   | `@void/react` の index が export する (型は `Context<VoidRouter \| null>`、`Context<NavigationState>`、`Context<Record<string, unknown> \| null>`)                                                                                                                        |
| docs の import の一覧 (`reference/api.md`「User-Facing Imports」) | 3 つの context を載せない。docs に書かれた公開 API ではない                                                                                                                                                                                                               |
| `VoidRouter`・`NavigationState`・`VisitOptions` の型              | `void/pages-client` から import できる                                                                                                                                                                                                                                    |
| `Link` の click                                                   | 同一 origin で修飾キーなしなら `event.preventDefault()` して `router.visit(href, options)` を呼ぶ (`@void/react` の `Link`)                                                                                                                                               |
| `action()` の router (2026-12-02、`@void/react` 1.12.2)           | `createActionClient` が `setActionRouter` で受けた router で送る (`dist/action-*.mjs`、`void` の `dist/pages/client.mjs`)。Void の runtime は起動時にページの router を登録する (`dist/runtime/pages-client.mjs`)。`setActionRouter` は index が export し、docs には無い |

## Decision

**`Link`・`useRouter`・`useNavigation`・`useShared` に依存する部品は、`src/test/app/void-router.tsx` の偽の router を `RouterContext` と `NavigationContext` に、テストが決めた値を `SharedContext` に渡して描く。**

- `createFakeRouter(initialPath)` は `VoidRouter` を満たし、`visit` を `visits` に記録し、`refresh` の options を `refreshes` に記録する。`navigate(path)` が URL を書き換え、遷移が commit された状態を作る
- `VoidRouterProvider` は 2 つの context を与え、`navigate` のたびに `useRouter()` の購読者を新しい値で描き直す。`navigation` を渡すと `useNavigation()` がその状態を返す
- `VoidRouterProvider` は描いた router の値を `setActionRouter` にも登録し、`action()` が偽の router の `visit` を通るようにする
- `VoidRouterProvider` に `shared` を渡すと `useShared()` がその値を返す。渡さないと `SharedContext` を与えない。2026-11-02 時点 (Void 1.4.0) の記録では、そのとき `useShared()` は Void のページの外と同じく throw していた

| 案                                                       | 評価                                                                        | 採否     |
| -------------------------------------------------------- | --------------------------------------------------------------------------- | -------- |
| export された context に偽の router を渡す               | `Link` の click の扱いまで本物のまま通る。docs に載らない export に依存する | **採用** |
| `vi.mock("@void/react")` で `Link` を素の `<a>` に替える | `Link` の click の扱い (修飾キー、`visit` への引数) を試せない              | 却下     |
| dev server を立てて Playwright で叩く                    | 遅く、部品の単位で試せない                                                  | 却下     |

## Consequences

- Void を上げたら、3 つの context と `setActionRouter` が `@void/react` の export に残っているかを確かめる。docs の公開 API ではないので、消えても通知されない
- 偽の router は Void の遷移 (loader の実行、title の更新、scroll、`visit` の決着の時点) を再現しない。本物の `visit` が決着する時点は Void docs「Pages Adapters」の React navigation completion が書く (下の「出典」)。偽物はすぐ決着する。それらに頼る振る舞いは dev server で確かめる
- `VoidRouter` の型が変わると `createFakeRouter` が型検査で落ちる。足場が追随し損ねたままテストが通ることは無い

## 出典

- Void docs「Pages Adapters」の React navigation completion (v1.11.0、2026-11-24 に原文を確認): https://github.com/voidzero-dev/void/blob/v1.11.0/docs/reference/api/pages.md#react-navigation-completion
