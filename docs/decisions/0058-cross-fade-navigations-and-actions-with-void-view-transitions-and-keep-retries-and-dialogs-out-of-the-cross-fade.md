# ADR-0058: 遷移と送信は Void の View Transitions でクロスフェードにし、再試行とダイアログの Popup はクロスフェードに混ぜない

- Status: Accepted
- Date: 2026-12-02
- 関連: ADR-0015 (Transition と `<ViewTransition>`)、ADR-0016 (送信は `usePageAction` から Void の `action()` で送る)、ADR-0020 (registry からの乖離)、ADR-0049 (遷移の読み上げ)、ADR-0056 (一覧の上のダイアログ。閉じる見せ方)

## Context

Void は `voidReact({ viewTransitions: true })` で、遷移を `document.startViewTransition()` に通す。既定の見せ方は新旧の画面のクロスフェードである (Void docs「View Transitions」)。ブラウザの API を直接呼ぶので、React の `<ViewTransition>` とは別物である (ADR-0015)。

| 出典                                                               | 内容                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Void docs「View Transitions」                                      | 有効にすると、`Link`、`router.visit()`、戻る・進むのすべての遷移に効く。`Link` の `viewTransition` と `router.visit` の `viewTransition` で遷移ごとに上書きできる                                                                                                                    |
| Void 1.4.0 のソース `packages/react/src/runtime/pages-client.ts`   | 2026-11-02 時点の記録では、遷移ごとに `options.viewTransition ?? viewTransitions` で決めていた。shell (loader の値) が届いてから `startViewTransition` を呼び、更新の callback は新しい props の commit まで待っていた。返った `ViewTransition` は使わず、`types` を渡す口は無かった |
| Void 1.4.0 のソース `packages/void/src/pages/client.ts`            | 2026-11-02 時点の記録では、page の action の送信 (`submitAction`) と `router.refresh()` も `router.visit()` を通っていたので、上の判定に乗っていた                                                                                                                                   |
| Void 1.4.0 のソース `packages/void/src/pages/navigation-engine.ts` | 2026-11-02 時点の記録では、戻る・進むは Void 自身の `popstate` の listener が決まった options で visit を始めていた。遷移ごとに View Transition を切る口は無かった                                                                                                                   |
| WCAG 2.3.3 (Understanding 2.3.3)                                   | motion animation は "does not include changes of color, blurring, or opacity which do not change the perceived size, shape, or position"。WCAG 2.2 の errata (2025-06-27) で、ぼかしは除外から外れた。クロスフェードは opacity の変化である                                          |
| CSS View Transitions Level 1                                       | 擬似要素は accessibility tree に出ない。旧画面の snapshot は静止画である                                                                                                                                                                                                             |

2026-11-02 に Void 1.5.0 の `@void/react` の `dist/runtime/pages-client.mjs` と同梱の docs を読み、上の 3 つのソースの挙動が同じであることを確かめた。`gh search issues` / `gh search prs` (`--repo voidzero-dev/void`、語は `view transition`・`viewTransition`・`hasUAVisualTransition`・`startViewTransition`・`transition types`・`popstate transition`) では、遷移ごとの type や戻る・進むの判定を足す issue と PR は見つからなかった。

### 実測

2026-11-02 に dev (Void 1.4.0、playwright-cli の headless の Chromium 156) で、`document.startViewTransition` を包んで遷移ごとに記録した。

| 遷移                                                             | View Transition | 擬似要素の animation             |
| ---------------------------------------------------------------- | --------------- | -------------------------------- |
| リンク (別のページ、一覧の上のダイアログを開く)                  | 1 回            | root の group・old・new が 250ms |
| 戻る・進む                                                       | 1 回            | 同じ                             |
| 検索の visit (`replace`)                                         | 1 回            | 同じ                             |
| `router.refresh()` (イベントハンドラから呼ぶ)                    | 1 回            | 同じ                             |
| page の action (削除、保存) を `viewTransition` の指定なしで送る | 1 回            | 同じ                             |

前の View Transition が始まりきる前に次の遷移が始まると、`AbortError: Transition was skipped. New ViewTransition started` が unhandled rejection になった。Void は返った `ViewTransition` を使っていなかったので、`ready` の reject を誰も拾わなかった。次の表は、`startViewTransition` を包まず、`ready` も読まずに、`unhandledrejection` と Playwright の `pageerror` を数えた (同日、同じ Chromium)。

| 操作                                                               | 繰り返し | unhandled rejection          |
| ------------------------------------------------------------------ | -------- | ---------------------------- |
| Enter で確定する検索を 3 回続ける (間を 0・10・20・30・40ms)       | 5 回     | 0ms と 20ms の 2 回で各 2 件 |
| 一覧の上のダイアログを開くリンクのあと、0・15・30・45・60ms で戻る | 5 回     | 0 件                         |
| `startViewTransition` を続けて 2 回呼ぶ                            | 1 回     | 2 件                         |

## Decision

**遷移と page の action の送信は、`vite.config.ts` の `voidReact({ viewTransitions: true })` でクロスフェードにする。再試行の `router.refresh()` はクロスフェードにしない。ダイアログの Popup はクロスフェードから切り出し、Base UI の開閉のアニメーションのまま見せる。ブラウザが自分で遷移のアニメーションを出した戻る・進むでは、View Transition を動かさない。**

| 遷移                                               | クロスフェード                                               | 決める場所                                            |
| -------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| リンク、`router.visit()` (検索の `replace` を含む) | する                                                         | `vite.config.ts`                                      |
| 戻る・進む                                         | する。ブラウザが遷移のアニメーションを出したときは動かさない | `src/lib/ua-visual-transition.ts` と `src/styles.css` |
| `router.refresh()` (再試行)                        | しない                                                       | 呼ぶ側の `router.refresh({ viewTransition: false })`  |
| page の action の送信 (redirect の先の描画を含む)  | する                                                         | `vite.config.ts`                                      |
| 一覧の上のダイアログを閉じる操作                   | しない                                                       | ADR-0056「閉じる見せ方」                              |

送信は Void の `action()` で送る (ADR-0016)。2026-12-02 時点 (Void 1.12.2) の記録では、`action()` は `viewTransition` を受けず (`dist/pages/client.d.mts` の `ActionOptions`)、送信は全体の設定に従った。同じ日に dev で、一覧の上のダイアログの検証の失敗・保存と行の削除を、`action()` の送信と `viewTransition: false` の送信で見比べたが、違いは分からなかった。止めるには `action()` の中身 (`submitAction`) を写すことになり (ADR-0016「検討した選択肢」)、得るものに見合わない。

再試行は遷移ではない。同じ URL の loader を読み直し、失敗の表示を読み直した中身に替える。Void の既定のままだと、失敗の表示と読み直した中身が 250ms クロスフェードで重なった (Context の実測)。呼ぶ側で `router.refresh({ viewTransition: false })` を渡す。2026-11-02 時点 (Void 1.4.0) の記録では、`router.refresh(options)` は options を `router.visit()` へそのまま渡していた (`packages/void/src/pages/client.ts` の `refreshPage`)。 全画面のエラー表示の再試行では、`viewTransition: false` は、境界の戻しを読み直した props と同じ commit に乗せる前提でもある (ADR-0050 の Consequences)。

| 案                                                                    | 評価                                                                                                                                                                     | 採否     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `viewTransitions: true` を全体に効かせ、再試行だけを切る              | 設定 1 つでリンク・送信・戻る・進むに効く                                                                                                                                | **採用** |
| 全体に効かせ、再試行と送信を切る                                      | 送信を切るには `action()` の中身を写すことになる。送信のクロスフェードは見比べて違いが分からなかった (上の段落)                                                          | 却下     |
| 全体は切り、`Link` と `router.visit` ごとに `viewTransition` を付ける | 付け忘れた遷移だけ切り替わり方が違う。戻る・進むは全体の設定に従う (Context の表の Void docs「View Transitions」) ので、全体を切ると戻る・進むでクロスフェードにできない | 却下     |
| 入れない                                                              | 遷移の切り替わりが見えない                                                                                                                                               | 却下     |

### ダイアログの Popup

`src/styles.css` が、Dialog・AlertDialog・Sheet の Popup (`data-slot` が `dialog-content`・`alert-dialog-content`・`sheet-content`) に `view-transition-name: match-element` と `view-transition-class: dialog` を付ける。`::view-transition-old(.dialog)` は隠し、`::view-transition-group(.dialog)` と `::view-transition-new(.dialog)` は動かさない。遷移の間も Popup は live の要素のまま描かれ、Base UI の開く・閉じるアニメーションがそのまま見える。Sheet は registry の部品を使う画面が無く、見た目を dev で確かめていない。Dialog と AlertDialog は `data-open`・`data-closed` の keyframes で、Sheet は `data-starting-style`・`data-ending-style` の transition で開閉する。どちらも Popup の要素そのものが動くので、同じ規則に入れる。`data-slot` を上書きする Popup (Sidebar の mobile の `SheetContent`) は当たらない。Sidebar を mobile で使う画面を足すときは、`[data-slot="sidebar"][data-mobile="true"]` を同じ規則に足す。

| 案                                                                  | 評価                                                                                                                                                                                                                                                                                  | 採否     |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Popup を要素ごとの名前で切り出し、新しい画像だけを動かさずに出す    | 閉じる遷移で、旧画面の静止画に残った Popup が 250ms かけて薄れる見え方が無くなる。`match-element` は要素ごとに名前を変えるので、2 つのダイアログが同時にあっても名前がぶつからない                                                                                                    | **採用** |
| 切り出さず、root のクロスフェードに任せる                           | 閉じる遷移で、旧画面の Popup が縮まずに 250ms かけて薄れ、その下で live の Popup が 100ms で閉じた (2026-11-02、dev、Chromium 156、animation を 10 分の 1 の速さにした screenshot)。切り出すと、開く遷移でも閉じる遷移でも、Popup は Base UI の fade と縮小で動いた (同じ screenshot) | 却下     |
| Overlay も同じ形で切り出す                                          | backdrop-filter のぼかしが Overlay の fade に合わせて薄れず、遷移の終わりで消えた (2026-11-02、dev、Chromium 156、animation を 10 分の 1 の速さにした screenshot)。切り出さないと、ぼかしは fade とともに薄れた                                                                       | 却下     |
| 一覧の上のダイアログの Popup にだけ印の属性を付け、印で名前を付ける | 名前を付ける対象を狭められるが、どのダイアログでも、遷移の間は Popup を live のまま見せるのが同じく正しい。属性を渡し忘れたダイアログだけが静止画で薄れる                                                                                                                             | 却下     |

### ブラウザが遷移のアニメーションを出した戻る・進む

Safari のスワイプのように、ブラウザが自分で遷移のアニメーションを出した戻る・進むで View Transition も動かすと、2 つのアニメーションが重なる。root layout (`pages/layout.tsx`) が `mirrorUAVisualTransition` で `popstate` の `hasUAVisualTransition` を `<html>` の `data-ua-visual-transition` に写し、`src/styles.css` が属性のある間、すべての View Transition の擬似要素の animation を `none` にする。animation が無い View Transition は、そのフレームで終わる。属性は次の `pointerdown` か `keydown`、またはアニメーションの無い戻る・進むで外す。

| 案                                                                            | 評価                                                                                                                 | 採否     |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| `popstate` の `hasUAVisualTransition` を属性に写し、CSS で animation を止める | Void の口を使わずに済む。対応は Safari 18、Chrome 118、Firefox 149                                                   | **採用** |
| `document.startViewTransition` を包み、印があれば `skipTransition()` する     | DOM の API を差し替え、Void が `startViewTransition` を 1 回だけ呼ぶという内部の呼び方に頼る                         | 却下     |
| Navigation API の `navigate` の `hasUAVisualTransition` で写す                | push と replace でも event が出るので、外す契機が要らない。対応は Safari 26.2 からで、Safari 18〜26.1 では二重に動く | 却下     |
| 判定しない                                                                    | スワイプで戻る・進むたびに、ブラウザの遷移と View Transition が二重に動く                                            | 却下     |

対応するブラウザの版は mdn/browser-compat-data 8.1.7 (2026-11-02 に確認) による。

## Consequences

- 一覧の上のダイアログを戻る・進むで閉じると、Popup は Base UI の閉じ方で消えるが、Overlay は root のクロスフェードで 250ms かけて薄れる。戻る・進むの遷移の `viewTransition` を Void の外から変える口は、2026-11-02 時点 (Void 1.4.0) では無かった (Context の表)。閉じる操作は `viewTransition: false` で、Popup も Overlay も Base UI の閉じ方になる (ADR-0056)。保存の redirect で閉じるときは、送信がクロスフェードに入るので、Overlay は戻る・進むと同じく薄れるとみている (推論。ADR-0056「閉じる見せ方」)
- Popup を切り出す `match-element` は Chrome 137、Safari 18.4、Firefox 144 から。対応しないブラウザでは Popup が root のクロスフェードに入り、閉じる遷移で旧画面の Popup が 250ms かけて薄れる
- 戻る・進むの読み込みの間に `pointerdown` か `keydown` が来ると、属性が先に外れ、ブラウザの遷移と View Transition が二重に動く
- 属性は次の `pointerdown`・`keydown` か、ブラウザがアニメーションを出さなかった戻る・進むまで残る。それらを伴わずに始まる遷移 (タイマーから始める `router.visit()`、`pointerdown` と `keydown` を出さない支援技術の操作) は、属性が残っていればクロスフェードしない
- 検索の visit も、打鍵が止まって URL が変わるたびにクロスフェードになる (ADR-0057)
- `prefers-reduced-motion: reduce` でもクロスフェードは止まらなかった (2026-11-02、Void 1.4.0 の dev で `reducedMotion: "reduce"` を偽装して、root の animation が 250ms のままだった)。クロスフェードは opacity の変化で、WCAG 2.3.3 の motion animation に当たらない。ダイアログの開閉は registry の部品の閉じ方のままで、reduced motion の扱いも registry の部品に従う
- 遷移が続けて始まると、飛ばされた View Transition の `AbortError` が unhandled rejection になった (Context の実測)。2026-12-02 時点 (`@void/react` 1.12.2 の `runtime/pages-client.mjs` の `startViewTransition`) の記録でも、Void は返った `ViewTransition` を使っていなかった。送信もクロスフェードに入るので、送信のあとすぐに遷移を始めたときも起こりうる (推論)。同じ日に dev で、行の削除の確定から 0〜400ms あけて別の行の編集を開く操作を 8 通り試し、unhandled rejection は出なかった。遷移は完了した。`src/` には `unhandledrejection` を受ける処理が無いので、本番では console に出るだけである。ブラウザテストは偽の router で描き、Void の View Transition を始めないので、テストの設定で `AbortError` を外す処理は持たない。テストで View Transition を自分で始めるときは、前の遷移の `finished` を待ってから次を始める
- 遷移の読み上げ (ADR-0049) はクロスフェードの間も働く。リンクで別のページへ移ると、focus は新しいページの `h1` へ移った (2026-11-02、dev)
- ブラウザテストは偽の router で描く (ADR-0048) ので、Void の View Transition は走らない。テストは `router.visit`・`router.refresh()` に渡る `viewTransition` と、`data-ua-visual-transition` のある間に擬似要素の animation が無いことを見る。Popup を切り出す規則は、`src/components/ui/dialog.test.tsx` が Popup の computed style の `view-transition-name` と `view-transition-class`、遷移の間に root の外の擬似要素が動かないことで見る。Popup が旧画面の snapshot に残らない見た目は、テストで見分けられない。dev で確かめる
- 再評価条件
  - Void が遷移の `ViewTransition` の `ready` を拾うようになったら、unhandled rejection の Consequences を外す
  - Void が戻る・進むの遷移に `viewTransition` を渡す口か、View Transition の `types` を持ったら、`data-ua-visual-transition` と閉じる遷移の Overlay を比べ直す

## 出典

この ADR が `node_modules/void/docs/` のパスで挙げた Void の docs は v1.4.0 を読んだ。固定した版は https://github.com/voidzero-dev/void/tree/v1.4.0/docs の下の同じパスにある。同梱の `node_modules/void/docs/` は今入っている Void の版のもので、v1.4.0 と同じ内容とは限らない。

- Void docs「View Transitions」: `node_modules/void/docs/guide/pages-routing/view-transitions.md`
- Void 1.4.0 のソース: `packages/react/src/runtime/pages-client.ts` (`startViewTransition`)、`packages/void/src/pages/client.ts` (`submitAction`、`refreshPage`)、`packages/void/src/pages/navigation-engine.ts` (`popstate` の listener)
- WCAG 2.3.3 の motion animation の定義と errata (Understanding 2.3.3): https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- 擬似要素と accessibility tree、`ready` が reject する条件 (CSS View Transitions Level 1): https://www.w3.org/TR/css-view-transitions-1/
- `view-transition-name: match-element` と `view-transition-class` (CSS View Transitions Level 2): https://www.w3.org/TR/css-view-transitions-2/
- 戻る・進むでブラウザが遷移のアニメーションを出したかを返す `hasUAVisualTransition` (MDN「PopStateEvent: hasUAVisualTransition」): https://developer.mozilla.org/en-US/docs/Web/API/PopStateEvent/hasUAVisualTransition
- 対応するブラウザの版 (mdn/browser-compat-data): https://github.com/mdn/browser-compat-data
