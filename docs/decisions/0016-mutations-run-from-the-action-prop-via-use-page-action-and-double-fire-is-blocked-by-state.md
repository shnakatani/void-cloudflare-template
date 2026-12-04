# ADR-0016: mutation は Action 層の `action` prop から `usePageAction` で呼び、二重発火は state だけで塞ぐ

- Status: Accepted
- Date: 2026-12-03
- 関連: ADR-0015 (ユーザー操作による更新は Transition を既定にする)、ADR-0017 (完了点と、後の送信による前の送信の取り消し)、ADR-0020 (registry コードは触らない。Action 層は registry の外に置く)、ADR-0058 (送信のクロスフェード)

## Context

mutation は、page の action (`.server.ts` の `action` / `actions`) を呼んでサーバーへ書き込む操作を指す。Void の client は `action()` (`@void/react`) で page の action を呼ぶ。2026-12-02 時点 (Void 1.12.2、`@void/react` 1.12.2) の記録では、`action()` は `createActionClient({ _resolveOnShell: true })` が返す関数で、`submitAction(router, interpolateRouteParams(url, params), { method, data, preserveScroll, _resolveOnShell: true })` を呼ぶだけだった。決着も失敗の分かれ方も `submitAction` (`void/pages-client`) が決めていた (Void の `dist/pages/client.mjs` の `createActionClient` と `submitAction`、`@void/react` の `dist/action-*.mjs`)。

### 制約: `action()` の失敗は 2 つの経路に分かれる

`node_modules/void/docs/guide/pages-routing/actions-and-forms.md`「`action()` Helper」「Validation Errors」は次のとおり書く。

| 失敗                                           | `action()` の結果                                                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 400・404・409・422・429 (呼び出し側で扱う失敗) | `{ ok: false, error }` で resolve する。`ValidationError` のフィールドのエラーは 422 の `error.body` に入る |
| 401・403・500・502、想定外の失敗               | throw する。docs は「framework の error boundary か error handling で扱う」と書く                           |

`ok: false` は resolve なので、呼び出し側が結果を読まなければ通知の無い失敗になる。

### 制約: registry の Button に action prop は無い

`src/components/ui/button.tsx` は shadcn registry の出力で、改変は ADR-0020 の許容リストに限る。
包んでいる `@base-ui/react` の Button の props は、2026-09-13 に読んだ 1.8.0 の `node_modules/@base-ui/react/button/Button.d.ts` では `NativeButtonProps` と `focusableWhenDisabled` だけで、`action` / pending 相当の prop は無かった。

| ライブラリ | 状況 (2026-09-13)                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base UI    | mui/base-ui#5133 (2026-06-27) が `action` / `on*ChangeAction` を提案。ラベル「waiting for 👍」、メンテナ返信なし                                                        |
| React Aria | adobe/react-spectrum#9894 (2026-04-08) が `action` / `changeAction` / `isPending` / `actionError` の RFC。2026-07-17 に実装を別 PR へ分割すると表明、merge 済み実装なし |
| shadcn/ui  | issue なし。Button のドキュメントは disabled + Spinner の例だけ                                                                                                         |

### 制約: Action の reject は、`useTransition` を呼んだ部品から境界へ投げられる

`useTransition` リファレンスは、`startTransition` に渡した関数が throw または reject すると最寄りの Error Boundary が fallback を出すと書き、「wrap the component where you are calling the `useTransition` in an error boundary」と案内する。
Error Boundary は画面ごと差し替わる。`action()` の throw を Action の reject のまま境界へ任せると、次のように見えた (2026-11-02 に dev で確認。void 1.4.0、react 19.3.1)。500 の行は 1.4.0 の `action()` で、取り消しの行は `_resolveOnShell` を渡す送信で測った。`_resolveOnShell` が変えるのは成功の resolve の時点なので、500 の行は付けても変わらないと見ている (推論)。

| 送信中に起きたこと                                                        | `action()` の決着                 | 画面                                                                         |
| ------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------- |
| 何も起きず、500 が返る (Action の持ち主は mount したまま)                 | `VoidActionError` (500) で reject | 全画面のエラーに替わる                                                       |
| 確認ダイアログを閉じた、または Action を持つ部品を消したあとに 500 が返る | `VoidActionError` (500) で reject | 何も出ない。toast も境界も出ない                                             |
| `Link` で遷移した                                                         | `AbortError` で reject            | 全画面のエラーは描画に出ずに遷移先が描かれたが、console に境界のエラーが出た |
| `router.refresh()` を始めた                                               | `AbortError` で reject            | 全画面のエラーが残る                                                         |
| 2 つ目の action を始めた                                                  | `AbortError` で reject            | 2 つ目の Action が終わった後に、全画面のエラーに替わる                       |

`AbortError` は、後から始めた visit が commit 前の visit を abort した結果である (ADR-0017「前提となる仕様」)。部品が消えた後の reject が消えるのは、投げる先の部品が無いためと推論している (react.dev は unmount のときを書いていない)。

### 制約: `action()` の送信は View Transition の設定に従い、redirect の先では先頭へ scroll する

- 2026-12-02 時点 (Void 1.12.2) の記録では、`action()` の options (`ActionOptions`) は `data`・`method`・`params`・`preserveScroll` で、`viewTransition` は無かった (`dist/pages/client.d.mts`)。送信は `voidReact({ viewTransitions: true })` に従ってクロスフェードになる。同じ日に dev で、検証の失敗・保存・削除の送信のたびに `document.startViewTransition` が 1 回呼ばれた
- Void は、その場で描き直す送信では scroll を保ち、redirect と別のページを開く送信では先頭か hash の先へ scroll する。`preserveScroll: true` を渡すと、redirect のあとも保つ (Void docs「Actions & Forms」の Scroll after submission)。2026-12-02 に Void 1.12.2 の dev で、一覧の上のダイアログからの保存と行の削除 (どちらも一覧へ redirect する) は、`preserveScroll` を渡さないと scroll の `y` が 1200 から 0 に戻った

### 制約: 取り消しの判定は `@void/react` に無い

2026-12-02 時点 (`@void/react` 1.12.2) の記録では、`@void/react` は `isVoidActionError`・`isCallSiteActionError`・`getValidationErrors` を export し、取り消し (`AbortError`) の判定は export しなかった (`dist/index.d.mts`)。`getValidationErrors` は、`errors` が配列でない object なら値を見ずに返していた (`void` の `dist/pages/client.mjs`)。取り消しの判定と `submitAction` を持つ `void/pages-client` は、`node_modules/void/docs/reference/api.md`「User-Facing Imports」の表に無い。

### 制約: 検証の失敗は送った URL のページとして描き直され、今のページへの送信には Void がページの query を足す

| 出典                                                                                                           | 内容                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Void docs「Actions & Forms」の Query parameters after submission                                               | 今のページへ送る action と form は、今のページの query を保つ。action と loader はその query を受け、ページの URL・scroll・履歴は変わらない。action の redirect には、Void が足した query は付かない                     |
| voidzero-dev/void#769 (v1.8.0 から)                                                                            | 今のページと同じ path へ送ると、`submitAction` が action の URL の後ろにページの query を足す。action の URL に書いた key が優先する。GET でない `Link` と `router.visit()` には足さない                                 |
| Void 1.4.0 のソース (`dist/protocol-*.mjs` の `handlePageMutation`、`dist/pages/client.mjs` の `submitAction`) | 2026-11-02 時点の記録では、検証の失敗 (422) で、要求の URL から action の名前の key を除いた URL で loader を走らせ直し、`errors` を載せたページを返していた。client はそのページを commit してから `ok: false` を返した |

ページの query でダイアログを開くページで、server の検証の失敗を返した。2026-11-02 に Void 1.4.0 の dev で、action の URL に query が無いと、ページは query の無い URL で描き直され、ダイアログが閉じ、エラーを置いた form ごと unmount して何も出なかった。2026-12-02 に Void 1.12.2 の dev で、action の URL に query を載せずに同じ送信をすると、ダイアログは開いたまま欄にエラーが出て、URL も変わらなかった。

## Decision

**mutation は `src/components/action/` の部品の `action` prop から、`usePageAction` の `run` で呼ぶ。失敗は `run` が通知し、Action の reject にしない。決着前の二重発火は state (Transition の `isPending` など) だけで塞ぐ。**

### Action 層 `src/components/action/`

`src/components/ui/` を包み、`action` prop を受ける部品を置く。ファイル名は包む先と同名にする (`button.tsx` → `ActionButton`)。
置くのは `button.tsx`、`alert-dialog.tsx`、`form.tsx`、`dialog.tsx` で、ボタンからの操作、確認ダイアログを挟む操作、フォームからの送信、フォームを持つダイアログの器に当たる。`form.tsx` だけは `ui/` に対応部品が無く、素の `<form>` を包む。
`dialog.tsx` の `ActionDialogContent` は `DialogContent` の中を `display: contents` の `ActionForm` で包む。form の置き場所の比較は `docs/guides/forms-and-inputs.md`「フォームを `DialogContent` の中に置く理由」にある。
React の `<form action>` + `useFormStatus` と、Void の `Form` / `useForm` は使わない。submit の経路を TanStack Form の `handleSubmit` (FormData を経由しない) にし、form の値と検証を TanStack Form に持たせる (Void の `useForm` は値とエラーを自分の state に持ち、`Form` は native の form action で送る。`actions-and-forms.md`「`useForm` API」)。決着前の二重 submit は部品側の dedupe で塞ぐ。`ActionForm` の context は `useFormStatus` と同じ形で pending を子孫へ渡す。

Void の `Form` と `useForm` で、一覧の上のダイアログからの保存を組んで観測した結果は次のとおりで、このテンプレートの form の要件 (失敗の toast と入力の保持、client の検証、通知の数) を満たせない。2026-12-03 に Void 1.12.2 (`@void/react` 1.12.2) の `vp build` と `vp preview` を headless の Chromium 158 で操作し、`throwOnError: false`・`preserveScroll: true`・`onSuccess`・`onError` を渡して測った (401 は cookie を消した送信、403 と 500 は action に一時的に足した例外、通信の失敗は要求の abort)。既定の `throwOnError` では、401・403・500 は 2026-11-03 の dev (Void 1.5.0) の観測と同じく、通信の失敗も、境界が出て入力が消えた。

| 要件                                    | `Form` + `useForm`                                                                                                                                                                                                                                                                                                                                                                                                                                     | `useForm` + 素の `<form action={form.post}>`                                                                                                                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401・403・500 を toast に出し入力を残す | `throwOnError: false` を渡せば満たせる。境界は出ず、ダイアログと入力が残り、`onError` が toast を出す。既定 (渡さない) では、throw が境界へ届き、全画面のエラーになって入力が消える                                                                                                                                                                                                                                                                    | 同じ                                                                                                                                                                                                              |
| 通信の失敗を toast に出し入力を残す     | 満たせない。`throwOnError: false` でも境界へ届き、入力が消える (Void docs「Actions & Forms」: "Network errors and other unexpected failures still throw")                                                                                                                                                                                                                                                                                              | 同じ                                                                                                                                                                                                              |
| 保存のあと scroll を保つ                | 満たせる。`useForm` の第 3 引数が `preserveScroll` を受け (`@void/react` 1.12.2 の `dist/index.d.mts`)、`true` を渡すと redirect のあとも scroll を保つ (Void docs「Actions & Forms」の Scroll after submission)                                                                                                                                                                                                                                       | 同じ                                                                                                                                                                                                              |
| client の検証                           | 止められない。`Form` が `onSubmit` を持ち、props から `Omit` されている。docs の `setError()` で欄にエラーは出るが、送信は止まらず、`onError` が server の検証の失敗 (欄のエラーの map) を受けた                                                                                                                                                                                                                                                       | `onSubmit` で自前に書ける                                                                                                                                                                                         |
| 通知は 1 組 (ADR-0026)                  | `FieldError` の文言と、`Form` の `role="alert"` の同じ文言が 2 つ並ぶ (422)。失敗の status では alert が toast と並ぶ (2026-12-03 は 500 で "Action failed with 500 Internal Server Error"、401 で "Unauthorized"。2026-11-03 の Void 1.5.0 では 409 で "Action failed with 409 Conflict")。500 の alert は `onError` の中の `form.clearError()` で消せた (ほかの status は測っていない)。送信中は form に `aria-busy="true"` が付く (ADR-0026 が却下) | alert は 1 つ                                                                                                                                                                                                     |
| 二重送信を止める                        | 満たせる。`Form` の `onSubmit` が pending の間 `preventDefault` する                                                                                                                                                                                                                                                                                                                                                                                   | 対策が無いと `useActionState` が 2 回目を積んで POST が 2 回になる。採用した案と同じく部品で塞げる。docs の `disabled={form.pending}` (native の `disabled`) では、2026-12-03 の測定で focus が `<body>` へ落ちた |
| ログインと登録                          | page の action が無く `ActionUrl` に無いので `useForm` に載らない。Void はサインインを client の `auth.signIn.email()` で示す (Void docs「Authentication」)                                                                                                                                                                                                                                                                                            | 同じ                                                                                                                                                                                                              |

部品が守る契約 (`action` の型、pending の a11y、二重発火、失敗、基盤への依存) は `docs/guides/react/updates.md`「Action 層の部品が守る契約」にある。

### 二重発火は state だけで塞ぐ

react.dev が示す形は `useTransition` の `disabled={isPending}` と `useFormStatus` の `disabled={pending}` で、どちらも state だけで決着前の再操作を止める。`useActionState` は再操作を queue に積み、拒否しない。
React はユーザー起点のイベントごとに次のイベントより前へ DOM 更新を終える (reactwg/react-18#21) ので、2 回目の実イベントは `aria-disabled` の部品に届き、Base UI が click を止める。

「同期に 2 回 dispatch すると `isPending` の描画前に 2 回目が届く」ことを理由に ref のフラグを併せ持つ形は採らない。この事象は実イベントでは起きず、フラグはその検証を通すためだけのものになる。

| 論点                       | 根拠                                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 実イベントの間に描画が済む | HTML 仕様「clean up after running script」は、スクリプトの実行コンテキストのスタックが空になるたびに microtask checkpoint を行う。React は SyncLane の描画を `queueMicrotask` で流していた (2026-09-13 に読んだ react-dom 19.3.0 の `scheduleImmediateRootScheduleTask`)     |
| React の保証               | reactwg/react-18#21 は、ユーザー起点のイベントごとに次のイベントより前へ DOM 更新を終えると明言している                                                                                                                                                                      |
| 同期 2 連射                | `dispatchEvent` を同期に 2 回呼ぶとスタックが空にならず checkpoint が挟まらない。同一要素へ同期に 2 回 click が届くことは実イベントでは起きない (label の activation behavior のように別要素へ転送される click とは別の話)。これを固定したテストは実装に無用の防御を要求する |
| 実測 (2026-09-13)          | CDP 経由の実クリックと Enter の 2 連射で action は 1 回。`disabled={isPending}` を外した mutant では 2 回呼ばれて落ちる (Action 層の button / form の 2 連射テストで実測)                                                                                                    |

二重発火の検証を実イベントで書く手順は `docs/guides/testing/user-interactions.md`「クリックを発火する」にある。

### mutation の書き方

mutation は `src/hooks/use-page-action.ts` の `usePageAction` を通し、TanStack Form から送るときは同じファイルの `usePageActionForm` を通す。呼び出し方は `docs/guides/react/updates.md`「mutation の書き方」にある。
`run` は `action()` の失敗で reject しない。失敗は `run` が通知し、Action の reject に任せない。

送るのは Void の `action()` で、`method`・`params`・`preserveScroll` と送る値をそのまま渡す。`action()` の結果の分かれ方 (`ok: false` と throw、`AbortError`) はそのまま受ける。`VoidActionError` の見分けは `@void/react` の `isVoidActionError` で行い、取り消しの判定と 422 の body の読み (`getValidationErrors` の値が文言であることを確かめる) は `src/lib/action-error.ts` に持つ (「制約: 取り消しの判定は `@void/react` に無い」)。送信はクロスフェードになる (「制約: `action()` の送信は View Transition の設定に従い、redirect の先では先頭へ scroll する」、ADR-0058)。

| `action()` の結果                                 | `run`                                                                                                             | 理由                                                                                                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 成功                                              | `onSuccess` を await して `true`                                                                                  |                                                                                                                                                                                                       |
| `ok: false`                                       | 422 のフィールドのエラーは `onValidationError` へ、それ以外は固定の文言の toast へ。`false`                       | 呼び出し側が結果を読み忘れても無通知にならない                                                                                                                                                        |
| 取り消し (`AbortError`)                           | 何も出さずに `false`                                                                                              | 後から始めた遷移や送信が前の送信を置き換えた結果で、利用者の操作の失敗ではない。2026-11-03 時点 (`@void/react` 1.5.0) の記録では、Void の `useForm` も握っていた (`dist/index.mjs` の `isAbortError`) |
| それ以外の throw (401・403・500・502・通信の失敗) | 生の error を `console.warn` に残し、toast に出して `false`。401 はログインし直しを案内する文言、ほかは固定の文言 | toast は Action の持ち主が unmount した後も出る (2026-11-02 に dev で確認)。境界に任せると、閉じたダイアログや消した行の失敗が消える                                                                  |
| `onSuccess` の throw                              | `console.error` に残して reject する                                                                              | 書き込みは成功しているので、「操作に失敗しました」の toast は誤りになる。Action の持ち主が unmount していれば、console にだけ残る                                                                     |

ページの URL の query (ダイアログを開く key、絞り込みの条件) は、action の URL に載せない。今のページと同じ path へ送れば Void が足して送り、検証の失敗でもページは同じ query の URL で描き直される (「制約: 検証の失敗は送った URL のページとして描き直され、今のページへの送信には Void がページの query を足す」)。action はページの条件を body ではなく `c.req.query()` で読み、redirect は URL を組む関数の値をそのまま `c.redirect` に渡す (ADR-0059)。

ページの query の運び方は次から選んだ。

| 案                                                             | 評価                                                                                                                                                                                                                                                             | 採否     |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Void が今のページの query を足すのに任せる                     | Void docs の Query parameters after submission の形。2026-12-02 に Void 1.12.2 の dev で、検証の失敗でダイアログが開いたまま欄にエラーが出た。Void が足した query は redirect に付かないので、閉じるはずのダイアログの key が行き先に残らない                    | **採用** |
| hook の option でページの query を受け、action の URL に載せる | Void docs の Named Actions の形 (`POST /users/42?update&tab=profile`)。載せた query は action の URL に書いた query として相対の redirect に混ざり、閉じるはずのダイアログの key が残る。呼び出し側ごとに query を組み直し、渡し忘れは lint でも型でも止まらない | 却下     |
| 条件を body で送り、action が redirect の URL を組む           | Void がページの query を足す (採用の行) ので、条件を body でも運ぶと同じ値を 2 か所で送ることになる                                                                                                                                                              | 却下     |
| action が自分で検証し、`c.json({ errors }, 422)` を返す        | 2026-11-02 時点 (Void 1.4.0) の記録では、GET でない ok でない応答は commit されず throw されていた (ソースで確認)。`withValidator` を外すので、生成される body の型が `Record<string, unknown>` になり、client の型の検査が消える                                | 却下     |

### 検討した選択肢

| 案                                                                                                                                   | 評価                                                                                                                                                                                                                                                                                         | 採否     |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| app 層に `src/components/action/` を置き `action` prop で包む                                                                        | React Conf 2025 デモと同じ構造。registry を触らず (ADR-0020)、基盤にも依存しない。dedupe と pending の実装が 1 箇所に集まる                                                                                                                                                                  | **採用** |
| Void の `Form` と `useForm` で送る                                                                                                   | `throwOnError: false` で 401・403・500 の入力は残るが、通信の失敗は境界へ届いて入力が消える。`Form` は client の検証で送信を止められず、alert が欄のエラーと重なる。素の `<form action={form.post}>` は client の検証を自前で持つ。ログインと登録は載らない (2026-12-03、Void 1.12.2 の測定) | 却下     |
| 呼び出し側で `action()` を直に呼ぶ                                                                                                   | `ok: false` を読み忘れると無通知の失敗になる。422 をフィールドへ写す処理が箇所ごとに散る                                                                                                                                                                                                     | 却下     |
| `usePageAction` の中で `action()` を呼ぶ                                                                                             | 公開の口だけで送れ、ページの query と scroll は `action()` が扱う。送信はクロスフェードになるが、2026-12-02 に Void 1.12.2 の dev で `viewTransition: false` の送信と見比べて違いが分からなかった (ADR-0058)                                                                                 | **採用** |
| `usePageAction` の中で `action()` の中身 (`submitAction`) を写し、`viewTransition: false` を足す                                     | 送信のクロスフェードを止められる。User-Facing Imports に無い `void/pages-client` の `submitAction` に依り、Void を上げるたびに写しを読み比べることになる                                                                                                                                     | 却下     |
| `usePageAction` から `router.visit` に `method`・`data`・`preserveScroll`・`viewTransition: false`・`resolveOn: "data"` を渡して送る | 公開の口だけで送れる。Void はページの query を足さず (voidzero-dev/void#769 は GET でない `router.visit()` を変えない)、422 を `ok: false` にする変換と失敗の分類 (`submitAction`) も無いので、写すことになる                                                                                | 却下     |
| `run` が `action()` の throw を捕まえず、Action の reject として境界へ届ける                                                         | Action の持ち主が unmount した後の失敗が何も出ずに消え、取り消しでも全画面のエラーが出る (「制約: Action の reject は、`useTransition` を呼んだ部品から境界へ投げられる」)                                                                                                                   | 却下     |
| ref や閉包のフラグで同一タスク内の 2 連射も塞ぐ                                                                                      | 実イベントでは起きない事象への防御で、その検証を書くためだけにフラグが要る (上の表)。react.dev の形 (`disabled={pending}`) から外れる                                                                                                                                                        | 却下     |
| 呼び出し側ごとに `useTransition` を書く                                                                                              | 決着前の dedupe と a11y の状態伝達を毎回書き直す                                                                                                                                                                                                                                             | 却下     |
| Base UI (mui/base-ui#5133) か React Aria (adobe/react-spectrum#9894) の出荷を待つ                                                    | どちらも 2026-09-13 時点で merge 済み実装が無く、時期も未定                                                                                                                                                                                                                                  | 却下     |
| 基盤を React Aria へ替えて action prop を待つ                                                                                        | shadcn CLI は `--base aria` を持つが、shadcn-ui/ui#11724 (2026-09-01) の実測で API parity が無く porting になる。Action 層は基盤非依存なので、この判断と切り離せる                                                                                                                           | 別 ADR   |

## Consequences

- `usePageAction` を通さずに `action()` を呼ぶと、`ok: false` が通知の無い失敗になり、throw は境界に届くか消える。lint で検出できないため、レビューで見る
- `*.test.*` を除くコードは、`void/pages-client` から型だけを import する (例: ADR-0048 の偽の router、`NavigationState` を読む部品、`src/lib/start-visit.ts`、`src/lib/visit-in-action.ts`)
- redirect の先のページの chunk が読めない送信は、`action()` が `TypeError` で reject し (2026-11-03 時点 (Void 1.5.0) の `submitAction` の記録、ADR-0049)、`run` は通信の失敗と見分けられずに toast に出す。server は書き込みを終えているので、`vite:preloadError` を受けた部品が action を持つページの path の文書を query なしで開き、toast は文書が替わるまでしか出ない。開くのは `useNavigation()` が `"submitting"` を描く送信 (form からの送信) だけで、`ActionButton` から `run` を先に呼ぶ送信では toast が残る (ADR-0049「chunk の読み込みの失敗」、ADR-0017「前提となる仕様」)
- 401・403・500 も toast で伝わり、画面は差し替わらない。Error Boundary (ADR-0050) が `usePageAction` の送信から受けるのは `onSuccess` の throw だけになる。認証切れの 401 も画面を差し替えずに toast で伝え、入力を残す。ログインへ送ると入力が消える (ADR-0053)。画面ごと差し替えたい失敗を扱うときは、`run` の失敗の分岐に足す
- Void がページの query を足すのは、今のページと同じ path の action へ送るときだけである。別のページの action へ送る画面を足すときは、検証の失敗の描き直しで query が落ちないかを dev で確かめる
- 取り消された送信がサーバーで走るかは、取り消した時点で要求がサーバーに届いていたかで分かれる。分かれ方と、後の送信が前を取り消すときの見え方は ADR-0017 が持つ
- 後続作業
  - 値を持つ部品の `changeAction` 版 (`checkbox` / `select` / `toggle` / `toggle-group` / `radio-group` / `combobox`)。`useOptimistic` で表示を先に進める設計が要り、Button 系とは別に扱う
  - React Aria への基盤変更の ADR。発火条件は「React Aria (adobe/react-spectrum#9894) の実装が出荷した」か「a11y 要件で Base UI に不足が出た」のどちらか
- 再評価条件
  - Base UI (mui/base-ui#5133) か React Aria (adobe/react-spectrum#9894) が出荷したら、Action 層の内部実装をライブラリの `action` prop へ寄せる

## 出典

この ADR が `node_modules/void/docs/` のパスで挙げた Void の docs は、書いた時点に同梱されていた v1.4.0・v1.5.0・v1.12.2 のどれかを読んだ (行に版を書いたものはその版。版の無い行は、その行を書いた commit の `package.json` の `void` の版を読んだ。commit は `git blame -w -M` で引く (同じファイルの中で動いた行も、書いた commit まで辿る))。固定した版は `https://github.com/voidzero-dev/void/tree/v<版>/docs` の下の同じパスにある。同梱の `node_modules/void/docs/` は今入っている Void の版のもので、読んだ版と同じ内容とは限らない。

- Void docs「Actions & Forms」: `node_modules/void/docs/guide/pages-routing/actions-and-forms.md`
- voidzero-dev/void#769 fix(pages): keep the page query when an action re-renders the page: https://github.com/voidzero-dev/void/pull/769
- React Conf 2025 Async React デモ: https://github.com/rickhanlonii/async-react
- `useTransition` リファレンス: https://react.dev/reference/react/useTransition
- `<form>` / `useFormStatus` リファレンス: https://react.dev/reference/react-dom/components/form / https://react.dev/reference/react-dom/hooks/useFormStatus
- reactwg/react-18#21 Automatic batching for fewer renders in React 18: https://github.com/reactwg/react-18/discussions/21
- HTML Standard「clean up after running script」: https://html.spec.whatwg.org/multipage/webappapis.html#clean-up-after-running-script
- mui/base-ui#5133 First class support for async react primitives: https://github.com/mui/base-ui/issues/5133
- adobe/react-spectrum#9894 RFC: Adopting Async React in React Aria Components: https://github.com/adobe/react-spectrum/pull/9894
- shadcn-ui/ui#11724 Bundle size audit across base / aria / radix: https://github.com/shadcn-ui/ui/issues/11724
