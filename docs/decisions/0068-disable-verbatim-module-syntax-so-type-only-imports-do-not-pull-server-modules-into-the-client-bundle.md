# ADR-0068: tsconfig の `verbatimModuleSyntax` を無効にし、型にだけ使う import から server のモジュールを client の bundle に入れない

- Status: Accepted
- Date: 2026-12-03
- 関連: ADR-0055 (client から `.server` の module の値の import を lint で止める)、ADR-0062 (TanStack Devtools を本番から外す)、ADR-0014 (メモ化を React Compiler に委ねる)、ADR-0047 (tsconfig を app・worker・node に分ける)、ADR-0007 (lint のルールの選定基準)

## Context

pages mode のページ (`pages/<path>.tsx`) は client と Worker の SSR の両方で動き、`.server.ts` の型を `import type { Props }` で読む (Void の docs「Loaders & Props」の Using the Data in Page Components)。
2026-11-07 時点 (Void 1.5.0) の記録では、Void は client のコードが `.server.ts` を import するのを止めなかった。止めるのは ADR-0055 の lint である。lint は `allowTypeImports` で型の import を通す。

### 漏れる仕組み

TypeScript の tsconfig reference「Verbatim Module Syntax」は、この option のもとでは "any imports or exports without a `type` modifier are left around." と書き、`import { type xyz } from "xyz";` が `import {} from "xyz";` に書き換わる例を示す。
Vite docs「Features」の TypeScript Compiler Options は、この option を "Other Compiler Options Affecting the Build Result" に挙げる。
残った import の先のモジュールは client の bundle に入り、トップレベルの処理 (`process.env` の読み出しなど) が client で走る。

2026-11-07 時点 (Void 1.5.0) の記録では、Void はこの option について案内を持っていなかった (下の表)。

| 確かめたもの                                                                                          | 内容 (2026-11-07、Void 1.5.0)                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node_modules/void/docs/`                                                                             | `verbatimModuleSyntax` と `isolatedModules` のどちらも出てこない                                                                                                                                                                     |
| `void init` が新しく書く `tsconfig.json` (`node_modules/void/dist/init-*.mjs` の tsconfig を作る分岐) | `target`・`module`・`moduleResolution`・`strict`・`esModuleInterop`・`skipLibCheck`・`types` と framework ごとの `jsx` だけを書く。`verbatimModuleSyntax` と `isolatedModules` は書かず、TypeScript の既定 (どちらも `false`) になる |

### テンプレートでの実測

`vp build` の client の出力 (`.cloudflare/output/v0/workers/default/assets`) に probe のモジュールが入るかを、目印の文字列で数えた (2026-11-07、Void 1.5.0、vite-plus 1.4.0、`@vitejs/plugin-react` 6.2.1、`oxc-transform-react` 0.156.0)。
probe のモジュールはトップレベルで目印の文字列を `console.info` に渡す。`.server` の probe は `src/` に置いて `process.env` も読み、`pages/` のページから import した。

| probe                                                             | ADR-0055 の lint | Compiler あり、`true` | Compiler あり、`false`    | Compiler なし、`true` | Compiler なし、`false` |
| ----------------------------------------------------------------- | ---------------- | --------------------- | ------------------------- | --------------------- | ---------------------- |
| probe なし                                                        | —                | 17 本の JS            | 17 本。中身の hash も同じ | 未測                  | 未測                   |
| `.server` から `import type { T }`                                | 通す             | 入らない              | 入らない                  | 入らない              | 入らない               |
| `.server` から `import { type T }`                                | 通す             | 入らない              | 入らない                  | **入る**              | 入らない               |
| `.server` の値を `typeof v` にだけ使う                            | 止める           | 入らない              | 入らない                  | **入る**              | 入らない               |
| 名前に `.server` の付かないモジュールから `import { type T }`     | 範囲の外         | 入らない              | 入らない                  | **入る**              | 入らない               |
| 名前に `.server` の付かないモジュールの値を `typeof v` にだけ使う | 範囲の外         | 入らない              | 入らない                  | **入る**              | 入らない               |

- 「Compiler なし」は `vite.config.ts` の `reactPluginOptions` を `{ compiler: false }` にした build である。probe なしの Worker の出力 (`bundle`) も、`true` と `false` で中身の hash が同じだった
- React Compiler を当てると、`true` でも漏れなかった。同じ記録では、`@vitejs/plugin-react` 6.2.1 の `vite:react-compiler` は `enforce: "pre"` で、`include` (既定は `/\.[tj]sx?$/`) に当たるファイルを `oxc-transform-react` の `transform` に通していた。`oxc-transform-react` 0.156.0 の `TransformOptions` に TypeScript の option は無く、tsconfig を読まずに TypeScript の構文を外していた (`index.d.ts`)。そのため `vite:oxc` が tsconfig を読む前に、型にだけ使う import が消えていた
- この働きは plugin の実装による。Compiler を外したとき、または plugin が TypeScript を外さなくなったときに、表の太字の経路が開く
- ADR-0055 の lint は `import { type T }` を型の import として通す。`true` のまま Compiler を外した build では、この書き方が lint にも型検査にも止められずに `.server` の module を client に入れた (上の表)

`vp check` の型検査 (vite-plus 1.7.0 の tsrs 7.1.0-beta.tsrs2) が、型を `type` 無しで import・再 export する書き方を止めるかを測った (2026-11-24)。

| 書き方                                                                  | `true`          | `false` だけ | `false` と `isolatedModules: true` |
| ----------------------------------------------------------------------- | --------------- | ------------ | ---------------------------------- |
| 型を `export type` 無しで再 export する (`export { T } from "./types"`) | TS1205 で止める | 止めない     | TS1205 で止める                    |
| interface を `type` 無しで import し、型にだけ使う                      | TS1484 で止める | 止めない     | 止めない                           |

## Decision

**`tsconfig.base.json` に `"verbatimModuleSyntax": false` と `"isolatedModules": true` を書く。型だけの import に `type` を書かせる lint のルールは足さず、ADR-0055 の lint の `allowTypeImports` もそのままにする。**

- `false` を省かずに書く。既定値に任せると、設定が無いことから決定を読み取れず、ほかの雛形から `true` が写されても気付けない
- `isolatedModules` は、`verbatimModuleSyntax` を外すと一緒に外れる。`false` だけにすると、型の再 export を `export type` 無しで書いても `vp check` が止めない (上の表)。Vite docs「Features」の TypeScript Compiler Options は `isolatedModules` を "Should be set to `true`." と書く
- lint を足さない理由は 2 つある。(1) `false` のもとでは、build の表の書き方はどれも client に入らなかった。単一のファイルの変換では型か値かを見分けられない型の再 export は、`isolatedModules` の TS1205 が止める。(2) `typescript/consistent-type-imports` と `typescript/no-import-type-side-effects` は、2026-11-07 に読んだ typescript-eslint (`72ad812d3c`) では recommended にも strict にも入っていなかった (ADR-0007。ルールの定義の `meta.docs` に `recommended` が無かった)
- Vite docs「Features」の Transpile Only は "Use the Type-Only Imports and Export syntax to avoid potential problems like type-only imports being incorrectly bundled" と書く。この問題は build の表の `false` の列では起きなかったので、書き方を lint で強いない

### `true` と lint のルールでの実測

2026-12-03 に、vite-plus 1.7.0 (同梱の oxlint 1.94.0、rolldown 1.2.19)、Void 1.12.2、`@vitejs/plugin-react` 6.3.0、`@tanstack/devtools-vite` 0.8.7 (`@tanstack/devtools-bundler-core` 0.1.4)、`@tanstack/devtools-a11y` 0.3.0、`@tanstack/react-table-devtools` 9.3.2 で測った。client の出力は `.cloudflare/output/v1/workers/default/assets` で数えた。`true` は create-vite の形 (`isolatedModules` の行を置かない) にし、`typescript/consistent-type-imports` (`fixStyle: separate-type-imports`) と `typescript/no-import-type-side-effects` を `error` で足した。build は Compiler なしで、`.cloudflare` と `dist` を毎回消した。上の表と同じ probe と、値として使う import の対照を置いた (対照はどの build でも 1 件入った)。

| probe                                                             | lint                          | 直し方                                  | `true`、ルールなし | `true`、直した後 | `false` と `isolatedModules: true` |
| ----------------------------------------------------------------- | ----------------------------- | --------------------------------------- | ------------------ | ---------------- | ---------------------------------- |
| `.server` から `import type { T }`                                | 報告なし                      | —                                       | 入らない           | 入らない         | 入らない                           |
| `.server` から `import { type T }`                                | `no-import-type-side-effects` | `--fix-suggestions` で `import type` に | **入る**           | 入らない         | 入らない                           |
| `.server` の値を `typeof v` にだけ使う                            | `consistent-type-imports`     | `--fix` で `import type` に             | **入る**           | 入らない         | 入らない                           |
| 名前に `.server` の付かないモジュールから `import { type T }`     | `no-import-type-side-effects` | `--fix-suggestions`                     | **入る**           | 入らない         | 入らない                           |
| 名前に `.server` の付かないモジュールの値を `typeof v` にだけ使う | `consistent-type-imports`     | `--fix`                                 | **入る**           | 入らない         | 入らない                           |

- probe の無い build は、Compiler ありでは `true` と `false` で 28 本 (JS は 17 本) のまま、違いは `jsx-runtime` に埋め込まれる 12 桁の ID だけだった (ID は tsconfig のバイトで変わり、同じ構成の 2 回の build は hash まで一致した)
- Compiler なしでは、`true` だけ 30 本になり、`@tanstack/devtools-ui` のフォント (`BricolageGrotesque-Bold.ttf`、`Inter-latin.woff2`) が、どの JS と CSS からも参照されずに入った。`src/components/app-devtools.tsx` から `a11yDevtoolsPlugin` と `tableDevtoolsPlugin` の import と使用を消すと 28 本に戻った。bundler-core は `plugins` に関数の呼び出しで渡した plugin の import を外さない (ADR-0062)。`<TanStackDevtools>` が消えて使われなくなったその import を、`false` の変換は落とし、`true` の変換は残すと見ている (推論)。フォントはどの JS と CSS からも参照されず、ブラウザは取りに行かない。同じ仕組みは上流で TanStack/devtools#562 が報告し、修正の TanStack/devtools#578 が 2026-12-03 の時点で open である。Compiler ありの今の build では入らない
- 今のコードで `true` にしたときの型の誤りは 0 件だった。2 つのルールの違反は 5 件で、3 件は自動で直り、`typeof import(...)` を型に書いた 2 件は `disallowTypeAnnotations` で止まり、自動では直らなかった

### 検討した選択肢

| 案                                                                                                     | 評価                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 採否     |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `false` と `isolatedModules: true`                                                                     | `false` は `void init` の雛形と同じ値になり、`isolatedModules` は Vite docs に従う。2026-11-07 には client の出力が `true` と hash まで同じで、`vp run verify` も通った。型にだけ使う import が漏れる経路が、plugin の実装によらず無くなる                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | **採用** |
| `false` だけ                                                                                           | `isolatedModules` が外れ、TS1205 などの単一のファイルの変換で壊れる書き方を `vp check` が止めなくなる                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 却下     |
| `true` のまま                                                                                          | 2026-11-07 の client の出力は `false` と同じだったが、それは React Compiler の plugin が先に TypeScript を外していたからである。Compiler を外すと、ADR-0055 の lint が通す `import { type T }` から `.server` の module が漏れ、名前に `.server` の付かないモジュールは lint の範囲の外で漏れた (実測)                                                                                                                                                                                                                                                                                                                                                                                                                                         | 却下     |
| `true` のまま、ADR-0055 の lint で `import { type T }` も止める                                        | `.server` への 1 つの経路は塞がるが、名前に `.server` の付かないモジュールへの 2 つの経路は残る。oxlint の `no-restricted-imports` が `import type` と `import { type T }` を分けて止められるかは確かめていない                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 却下     |
| `true` のまま、`typescript/consistent-type-imports` と `typescript/no-import-type-side-effects` を足す | create-vite の react-ts の `tsconfig.app.json` と TypeScript 6.0.3 の `tsc --init` が書く `true` を保つ形 (`tsc --init` は 2026-12-03 に打って確かめた)。Void の `void init` の雛形は書かず、`false` になる。2026-12-03 の実測 (上の「`true` と lint のルールでの実測」) では、2 つのルールで直すと表の 5 行は Compiler なしでも出力に入らなかった。代わりに、ADR-0007 の基準に無いルールを 2 つ足すことになり、`import { type T }` の 2 行は `--fix` では直らず `--fix-suggestions` が要る (commit の hook は `--fix` だけを打つので、lint の誤りで止まる)。既存のコードの違反は 5 件で、3 件は自動で直り、型の位置の `import()` の 2 件は `consistent-type-imports` の `disallowTypeAnnotations` (設定で切れる) が止め、自動では直らなかった | 却下     |

## Consequences

- 型にだけ使う import は、`type` を書いても書かなくても出力から消える。`type` を付けずに型を import しても、型検査は止めない (TS1484 は `verbatimModuleSyntax` のときだけ出る)
- 型にだけ使う import の先のモジュールは、トップレベルの処理が走らない。副作用のために読むモジュールは `import "m"` と書く
- 型を再 export するときは `export type` と書く。`isolatedModules` が TS1205 で止める
- client から `.server` の module の値を import すれば、出力に入る。遮断は引き続き ADR-0055 の lint が持つ
- dev server での挙動は測っていない
- 再評価条件: Void の docs か `void init` の雛形が `verbatimModuleSyntax` に触れたとき。`true` のもとで、Compiler を外した build の「テンプレートでの実測」の表の太字の経路が閉じたとき (表を測り直す)

## 出典

この ADR が `node_modules/void/docs/` のパスで挙げた Void の docs は v1.5.0 を読んだ。固定した版は https://github.com/voidzero-dev/void/tree/v1.5.0/docs の下の同じパスにある。同梱の `node_modules/void/docs/` は今入っている Void の版のもので、v1.5.0 と同じ内容とは限らない。

- Void の docs「Loaders & Props」の Using the Data in Page Components: `node_modules/void/docs/guide/pages-routing/loaders.md`
- Void 1.5.0 の `void init` が書く tsconfig: `node_modules/void/dist/init-*.mjs` (2026-11-07 に確認)
- `@vitejs/plugin-react` 6.2.1 の `vite:react-compiler`: `node_modules/@vitejs/plugin-react/dist/index.js`
- `oxc-transform-react` 0.156.0 の `TransformOptions` と `transformSync` の docstring: `index.d.ts`
- TypeScript の tsconfig reference「Verbatim Module Syntax」(TypeScript-Website `205122bb73`、2026-11-07 に確認): https://github.com/microsoft/TypeScript-Website/blob/205122bb73dcbf6f3b373de5bdb0d9fa5434d015/packages/tsconfig-reference/copy/en/options/verbatimModuleSyntax.md
- Vite docs「Features」の TypeScript Compiler Options と Transpile Only (vitejs/vite `b3cb0575af`、2026-11-07 に確認): https://github.com/vitejs/vite/blob/b3cb0575aff63004a71301a1ec798aeea2aa05d7/docs/guide/features.md
- typescript-eslint の `consistent-type-imports` と `no-import-type-side-effects` の定義 (`72ad812d3c`、2026-11-07 に確認): https://github.com/typescript-eslint/typescript-eslint/tree/72ad812d3c63808b53e813d9a5c506f21aa88ea1/packages/eslint-plugin/src/rules
- create-vite の react-ts の `tsconfig.app.json` (`verbatimModuleSyntax: true`、vitejs/vite `197b68fd92`、2026-12-03 に確認): https://github.com/vitejs/vite/blob/197b68fd9276b9dfe02f1fb1f98ba338bb50753c/packages/create-vite/template-react-ts/tsconfig.app.json
- TanStack/devtools#562 (plugin の factory の import が本番から外れず、フォントが出力に残る) と修正の TanStack/devtools#578 (2026-12-03 の時点で open)
