# ADR-0014: メモ化は React Compiler に委ね、予防的なメモ化を強制しない

- Status: Accepted
- Date: 2026-12-26
- 関連: ADR-0007 (React Compiler ルールの選定基準)、ADR-0005 (依存の待機と pin の一般則)、ADR-0020 (registry コードは改変しない)

## Context

「JSX の prop に新しい参照を渡すな」という型の lint ルール群 (`react-perf` 系) は、効果の有無を区別せず全箇所へ予防的なメモ化を強制する。
メモ化が実際に効果を持つのは React 公式が挙げる 2 つの場面に限られる。

> Caching a function with `useCallback` is only valuable in a few cases:
>
> - You pass it as a prop to a component wrapped in `memo`.
> - The function you're passing is later used as a dependency of some Hook.

前者は base-ui が render 要素を毎レンダー `cloneElement` で複製し primitive も `memo` を持たないため成立しない。
公式の lint 体系にも対応物がない。`eslint-plugin-react-hooks` v7 のルールは Rules of React の強制と、Compiler がサポートしない構文の検出と、手動メモ化との整合に分かれ、「prop に新しい参照を渡すな」型のルールは 1 つも無い。

## Decision

**React Compiler を `infer` モードで導入し、予防的なメモ化を強制する lint プラグインを積まない。**

- `@vitejs/plugin-react` の `compiler` オプション (`oxc-transform-react`) で Compiler を適用し、`compilationMode` は既定の `infer` を使う。babel は経路から外す
- `react-perf` などメモ化を強制するプラグインを `lint.plugins` に置かない
- 分割後の React Compiler ルールは `correctness` / `perf` のカテゴリ経由と `react/unsupported-syntax` の名指しで入れる。未実装による bail out を報告する `react/todo` は有効にしない
- 手動メモ化を外すのは、撤去前後でコンパイル出力が悪化しないことを実測できた箇所だけとする
- Compiler がカバーしない箇所を欠陥として扱わない。判断は実測された性能劣化で行い、予防的なメモ化は入れない
- bail out は `compiler.reportDiagnostics` でビルドログへ出す。期待値として固定する検査は持たない

### 手動メモ化を残す条件

React チームは既存コードの手動メモ化を残すよう推奨している。撤去の前後で比べる指標と計測のコードは `docs/guides/react/memoization.md`「手動メモ化を外すか判定する」にある。

registry コード (`src/components/ui/`) は ADR-0020 の統制対象なので、この判定の対象にせず改変しない。

### bail out をビルドログへ出す

`viteReact` の `compiler.reportDiagnostics` を `true` にして、Compiler が諦めた箇所をビルドログへ出す。テストの分岐での扱いは `docs/guides/testing/configuration.md`「テストでも React Compiler を通す理由」にある。
既定は `false` で、最適化が外れたことがどこにも現れない。
2026-09-02 時点 (`@vitejs/plugin-react` 6.1.1 の `dist/index.js`) の記録では、`result.fatal` が立つ診断は `reportDiagnostics` によらず `this.error` で transform を失敗させ、ビルドが落ちた。ただし fatal になるのはパース・意味解析・オプション検証の失敗で、Compiler 自身の診断は `panicThreshold` の既定 `none` により recoverable に留まっていた。

bail out の一覧を期待値として固定する検査は置かない。理由は 3 つある。

| 理由                     | 内容                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 直さない検査になる       | 落ちてもコードは直さず期待値を書き換えるだけになる (Compiler がカバーしない箇所を欠陥として扱わない決定)。修正義務のない赤信号は、上流更新のたびに文言と件数で鳴る。適用経路を babel と oxc で替えるだけで bail out の件数が変わった (2026-09-02 時点 (`@vitejs/plugin-react` 6.1.1) の記録) |
| 守ると謳う経路を守れない | Compiler を直接呼ぶ検査は `vite.config.ts` を読まない。`compiler` オプションを外しても検査は緑のままになる                                                                                                                                                                                   |
| 残りは他が見ている       | パース・意味解析の失敗はビルドが落ちる。パッケージの欠落も `config` フックが `this.error` を投げる                                                                                                                                                                                           |

この検査を置く動機になりうるのは、`@babel/core` 8 系が最適化を silent に落とすことである。Compiler を `compiler` オプションで適用して babel を経路から外しているので、その動機は無い。

### 未実装による bail out を lint で報告しない

oxlint 1.79 で `react/react-compiler` と `reportAllBailouts` は廃止され、診断は 22 のルールへ分割された。
未実装による bail out は `react/todo` が担う (カテゴリ分けと選定の基準は ADR-0007)。

`react/todo` を `"error"` にすると bail out を修正すべき違反として扱うことになり、Compiler がカバーしない箇所を欠陥として扱わない決定と矛盾する。原因は Compiler の未実装でありコードの誤りではない。
`vp lint -D react/todo` が報告するのは registry コードだけで、ADR-0020 により書き換えない (2026-09-02 確認)。件数は上流の追随で動くため、必要なときにこのコマンドで数える。

`vp lint -D react/todo` は `reportDiagnostics` の退路としてその場で叩く (2026-09-02 に、ビルドログと同じ bail out を同じ数だけ報告すると確かめた)。使い方は `docs/guides/react/memoization.md`「React Compiler の診断を読む」にある。
`"warn"` にもできない。`vp check` は warn を exit 0 で通すため、gate に載らないルールは設定してあるだけの状態になる。

`react/unsupported-syntax` は分けて扱い `"error"` で入れる。
こちらが指すのは Compiler が対応する予定のない構文 (`this` / `with` / インライン `class` 宣言) で、書き換えれば消えるためコード側の欠陥として扱える。

### 検討した選択肢

| 案                                           | 評価                                                                                                                                                                                                                                                                                                                                                    | 採否     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Compiler 導入 + 予防的メモ化ルールを積まない | 指摘の大半を Compiler が自動で担い、手作業がゼロになる。代償はビルド時間の増加                                                                                                                                                                                                                                                                          | **採用** |
| メモ化ルールを有効にして全箇所を修正         | Compiler 環境では推奨形の方がコンパイル出力が大きくなる。base-ui の `render` prop 標準形にも反する                                                                                                                                                                                                                                                      | 却下     |
| `compilationMode: "annotation"` で段階導入   | 対象が `"use memo"` を書いた関数に限られ、ルールを積まない根拠 (全関数が対象) が成り立たない                                                                                                                                                                                                                                                            | 却下     |
| Compiler の適用を oxc ネイティブで行う       | `@vitejs/plugin-react` 6.1 の `compiler` オプションで babel を経路から外せる。experimental だが退避は版を下げるだけで足りる                                                                                                                                                                                                                             | **採用** |
| Compiler の適用を babel で行う               | `@babel/core` が 8 系で最適化を silent に落とすため major の停止が要り、ビルドも延びる                                                                                                                                                                                                                                                                  | 却下     |
| bail out をビルドログへ出す                  | 見えるのは処理を試みて失敗した箇所だけで、対象外の関数はイベントすら出ない。それでも維持コストがゼロなので採る                                                                                                                                                                                                                                          | **採用** |
| bail out の一覧を検査で固定する              | 落ちてもコードは直さず期待値を更新するだけになる (Compiler がカバーしない箇所を欠陥として扱わない決定)。検査自体も `vite.config.ts` の配線を見ない                                                                                                                                                                                                      | 却下     |
| `react/invariant` を `"error"` で名指しする  | 上流は Compiler 自身の不具合の報告とし、コードの誤りではないとする (Oxlint docs「react/invariant」)。書き換えで消える形もあるが (2026-12-26、oxlint 1.98.0。関数の中に、その関数と同名の変数を置く形など)、代償は最適化されないことだけで、gate で止めると、Compiler がカバーしない箇所を欠陥として扱わない決定と矛盾する。諦めた箇所はビルドログに出る | 却下     |

## Consequences

- Compiler の適用は experimental な機能に乗る (`@vitejs/plugin-react` の README が明記)。壊れたときの退避は `docs/guides/react/memoization.md`「React Compiler の診断を読む」にある
- 2026-11-27 に Void 1.12.0 と `@vitejs/plugin-react` 6.3.0 で確かめると、自前コードの SSR の出力にメモ化は入っていなかった。plugin の `vite:react-compiler` (`dist/index.js`) は、`consumer` が `"server"` の環境では Compiler を掛けていなかった。`vp build` の出力で、Compiler が書く `Symbol.for("react.memo_cache_sentinel")` の比較を数えると、`dist/client` の自前の部品にはあり、`dist/ssr` には React 自身の定義にしかなかった。SSR は単一レンダーの経路なのでメモ化の効きどころが無い
- Todo の bail out はビルドログにしか出ない。増減はゲートにならず、気づくのはログを読んだときになる。Compiler がカバーしない箇所を欠陥として扱わないと決めているので、この非対称は意図どおりである
- Compiler が黙って外れる経路 (`vite.config.ts` から `compiler` オプションが消える) を機械で見張るものは無い。塞ぐならビルド成果物を見る検査が要る
- Compiler への委譲は、手で書くメモ化を否定しない。新しいコードでも、性能の問題が出た箇所と、値の同一性を精密に制御する箇所 (effect の依存など) には手で書く (React Compiler の Introduction「What should I do about useMemo, useCallback, and React.memo?」)。場面ごとの書き方と順序は `docs/guides/react/memoization.md`「手動メモ化を書く」にある
- Rules of React の検査を外すと Compiler が bail out する土壌ができる。分割後のルール群は導入の前提として据え置く
- `compiler` オプションが experimental でなくなったら、このオプションで Compiler を適用する決定を見直す

## 出典

- React Compiler installation: https://react.dev/learn/react-compiler/installation
- React Compiler introduction (新しいコードで `useMemo` / `useCallback` を精密な制御に使う推奨): https://react.dev/learn/react-compiler/introduction
- useCallback (メモ化が価値を持つ 2 条件): https://react.dev/reference/react/useCallback
- eslint-plugin-react-hooks のルール一覧: https://react.dev/reference/eslint-plugin-react-hooks
- 既存コードの手動メモ化を残す推奨: https://github.com/reactwg/react-compiler/discussions/16
- bail out を lint で報告しない設計: https://github.com/reactwg/react-compiler/discussions/24
- Oxlint docs「react/invariant」(Compiler 自身の不整合の報告で、その関数は最適化されない): https://oxc.rs/docs/guide/usage/linter/rules/react/invariant.html
- Todo の bail out は未実装の構文で、コードの誤りではないという React チームの説明: https://github.com/react/react/issues/31532#issuecomment-2474533557
- `@babel/core` 8 系のバグ (babel 経路を却下する根拠): https://github.com/react/react/issues/36868
- 診断が 1 ルールに束ねられていた件と、その解消 (per-category ルールへの分割): https://github.com/oxc-project/oxc/issues/23538 / https://oxc.rs/blog/2026-08-18-react-compiler-support
- oxc ネイティブ統合の追加 (`compiler` オプションと `oxc-transform-react`): https://github.com/vitejs/vite-plugin-react/pull/1419
- `@vitejs/plugin-react` の README の「React Compiler」(native 版が experimental であること。2026-11-23 に `plugin-react@6.3.0` のタグの原文を確認): https://github.com/vitejs/vite-plugin-react/blob/plugin-react%406.3.0/packages/plugin-react/README.md#react-compiler
