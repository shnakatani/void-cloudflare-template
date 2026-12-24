# テストのユーザー操作

ブラウザテストでユーザー操作を発火する手段と、animation・マウスの位置・入力部品・debounce の扱いを持つ。

| 決定                                                                                           | ADR      |
| ---------------------------------------------------------------------------------------------- | -------- |
| mutation は Action 層の `action` prop から `usePageAction` で呼び、二重発火は state だけで塞ぐ | ADR-0016 |
| 数値入力に `type="number"` を使わず Base UI の NumberField に寄せる                            | ADR-0021 |

## how-to

### クリックを発火する

手段は場面で決める。合成イベントは使わない (「合成イベントが実物からずれる理由」)。`.click()` が弾かれたら、Playwright のエラー文言が示す条件を読んでから行を選ぶ。通るまで手段を替えると、実物で起きない事象を固定する。

| 場面                                                  | 使うもの                                                                                                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 既定                                                  | `locator.click()`                                                                                                                                                          |
| Playwright に弾かれ、キーボードで同じ活性化が起こせる | `userEvent.tab()` で対象へフォーカスを移し (直前の実クリックで乗っているならそのまま)、`userEvent.keyboard("{Enter}")`。キーボードは enabled / hit-target の判定を受けない |
| Playwright に弾かれ、pointer 経由の click が要る      | `.click({ force: true })`。対象に `pointer-events: none` が当たっていないことを先に確かめる                                                                                |
| 無効化された要素が反応しないことの検証                | `pointer-events` と状態属性で見る。イベントを対象へ届かせて、ライブラリ内部のガードまで見に行かない                                                                        |
| 決着前の二重発火の検証                                | 上の実イベントを 2 回。`await Promise.resolve()` で間隔を作らない                                                                                                          |

条件の定義は [Playwright docs「Auto-waiting」][] が持つ。`.click()` は、定義に無い viewport 内の座標の確認でも落ちる。どの検査で落ちたかは、エラーの Call log の文で見る。このリポジトリで弾かれる典型は次のとおり。

| 落ちる例                                                                                                                                                 | 扱い                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| native `disabled` の要素、`aria-disabled="true"` の祖先を持つ要素                                                                                        | 押すのは、反応しないことを確かめるときだけにする。そのとき、対象に `pointer-events: none` が当たっていれば上の表の「無効化された要素が反応しないことの検証」の行に従う。当たっていない `aria-disabled` の要素は `force: true` で押して変化しないことを見る (「合成イベントが実物からずれる理由」)。押せるはずの要素が落ちたら、手段を替えず、有効にならない原因を調べる |
| `sr-only` の文字 (1px + clip)。置き場所によって、hit target の確認か viewport 内の座標の確認で落ちる (「`sr-only` の文字が落ちる検査」)                  | `.click()` で押さず、`getByRole(..., { name })` で本体を掴む                                                                                                                                                                                                                                                                                                            |
| modal の popup (Dialog、AlertDialog) を開いている間の、popup の外の要素。画面全体を覆う Viewport が hit target になる (「modal の外の要素が落ちる検査」) | 押す前に popup を閉じる。`force: true` の click は外の要素に届かない                                                                                                                                                                                                                                                                                                    |
| `pointer-events: none` の要素。下の要素が hit target になる                                                                                              | 反応しないことを確かめるなら、上の表の「無効化された要素が反応しないことの検証」の行。`force: true` の click も下の要素へ落ちる (「合成イベントが実物からずれる理由」)                                                                                                                                                                                                  |

- `force: true` は actionability の検査の一部を飛ばす ([Playwright docs「Auto-waiting」][] の Forcing actions)。飛ぶ検査と残る検査は「force が飛ばす検査と残る検査」にある
- force でも座標は要る。animation を戻したテストでは、スライドインの途中の要素が "Element is outside of the viewport" で落ちるので、settled を待って押す (「force が飛ばす検査と残る検査」)
- 合成イベントを足したくなったら、先に `force: true` で届くかを測る。届くなら合成イベントは要らない

### スクロールさせる

`userEvent.wheel` をスクロールの手段にしない。wheel は `wheel` イベントを聞く UI (拡大縮小、横スクロールのタブ、canvas) を検証するための操作で ([Vitest docs「userEvent.wheel」][] の warning)、スクロールが終わるのを待たずに返る ([Playwright docs「mouse.wheel」][]: "does not wait for the scrolling to finish")。

| 目的                               | 書き方                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------ |
| 要素を表示させてから操作する       | locator の操作 (`click()` など) に任せる。操作の前に自動でスクロールする |
| スクロール位置そのものが要る       | `element().scrollTop = n` か `element().scrollIntoView()` で作る         |
| `wheel` イベントへの反応を検証する | `userEvent.wheel`                                                        |

### animation を戻すテストを書く

animation は `src/test/browser/browser-setup.tsx` が毎テスト止める (「animation を無効にして走らせる理由」)。閉じかけの popup が残る窓そのもの (二重発火の dedupe など) を検証するテストだけ、次の形で戻す。

- 本文の先頭で `enableAnimations()` を呼ぶ。テストが終わった時点で、`enableAnimations()` が登録した `onTestFinished` が既定へ戻すので、戻す処理は書かない (「animation を戻す経路」)
- 閉じかけの popup へ操作を送るテストは、`stretchExitAnimation()` も呼んで窓を開けたままにする。閉じるアニメーションは 100ms ほどで、先の操作の `await` がそれより遅く返ると、次の操作の前に popup が外れる (2026-12-24 に、確定の click のあとに 300ms の待ちを挟むと、次の `toHaveFocus()` が時間切れで落ちた)
- animation を戻すテストは `.concurrent` を付けずに書き、並行の `describe` の外に置く。フラグと停止用の CSS は page 全体に効き、並行して走る別のテストでも animation が戻る
- 停止用の CSS は `*`、`*::before`、`*::after` に当たり、View Transition の擬似要素 (`::view-transition-old(…)` など) には当たらない。View Transition は既定でも本番の時間で流れる (停止用の CSS を入れたまま、root の擬似要素の animation が 250ms だった。2026-10-12、Chromium 153)。擬似要素の animation は、`ready` の後に `document.getAnimations()` を `effect.pseudoElement` で選んで読む。registry の部品の animation と比べるときは、比べる側のテストで `enableAnimations()` を呼ぶ
- popup の閉じるアニメーションの形は、`data-closed` が付いた時点に `MutationObserver` の中で `getAnimations()` から読む。`getAnimations()` は呼んだ時点で style の変更を反映するので、属性が付いた直後でも閉じるアニメーションを返す ([Web Animations「The Animatable interface mixin」][])。`animationstart` では読まない。event は次のフレームで、`finished` を解決して microtask を流したあとに送られる ([Web Animations「update animations and send events」][])。Base UI 1.8.0 の `useAnimationsFinished` は閉じるアニメーションの `finished` を待って popup を外していた ([Base UI の `internals/useAnimationsFinished.ts`][])。そのフレームが閉じるアニメーションの時間以上遅れると、event が届く前に popup が外れた (2026-10-12、Chromium 153。閉じるアニメーションが 100ms の popup で、操作の直後のフレームを 150ms 塞ぐと、`animationstart` が届く前に popup が外れた。50ms では外れなかった)
- 無限アニメーション (Spinner) も既定では時間が 0 秒になり、描画の時点で終わっている (`getAnimations()` が空、2026-09-27 に実測)
- 既定では閉じた popup が次の描画で unmount するので、`data-ending-style` は観測できない
- popup を閉じた後に `expectNoA11yViolations()` を呼ぶときは、先に popup の要素を `expectRemoved()` で待つ。既定では窓が無いが、animation を戻したテストでも同じ形で書く
- 閉じた後の行の取得に `includeHidden` を渡さない。既定では確定直後の行が `aria-hidden` の配下に残らない。モーダルが開いている間の取得には引き続き要る
- transition の後に「変化しないこと」を見るテスト (実例は `src/components/parts/segmented-radio-group.test.tsx` の hover) は、retry では途中値の前に通ってしまう。animation を戻したら、変化する側の値を先に待ってから見る
- モジュールの最上位で描画や算出値を読まない。`beforeEach` より前に走るので、`beforeEach` が立てる既定より前の状態を読む

### マウスの位置を退避する

- click などで実マウスを動かしたテストは、overlay (ダイアログ、popup) が閉じる前に `parkMouse()` (`src/test/browser/park-mouse.ts`) でマウスを退避する。乗ったままだと、閉じて露出した要素の hover 配色と transition を axe が測り、色の実測が揺れる
- テストの始まりの退避は、`src/test/browser/browser-setup.tsx` の `beforeEach` が毎テスト行う (「animation を戻す経路」)

### popup を開いた直後にキーを送る

Base UI の popup (Dialog、AlertDialog、Drawer、Popover、Menu、Select、Combobox。どれも `FloatingFocusManager` で開いたときの focus を当てる) を開いた直後に、開いたときの focus が当たる要素へキーを送るときは、`expect.element(<focus を受ける要素>).toHaveFocus()` で focus が届いたのを待ってから送る (「popup の初期 focus が遅れて当たる理由」)。届く前のキーは popup の外 (開く操作をした要素か body) に当たり、スクロールの End や確定の Enter が効かない。

| 開いたあとの操作                                                         | focus を待つか                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 開いたときの focus が当たる要素へキーを送る (End でスクロールする、など) | 待つ                                                                         |
| click や `focus()` で popup の中へ focus を移してからキーを送る          | 待たなくてよい。Base UI は、中へ移った focus を開いたときの focus で奪わない |
| Escape で閉じ、閉じたあとの focus は確かめない                           | 待たなくてよい。Base UI は Escape を document の keydown で受ける            |

- focus を受ける要素は部品の `initialFocus` で決まる。Dialog と AlertDialog の既定は、popup の中に tabbable があれば最初の tabbable、無ければ popup 自身である ([Base UI docs「Alert Dialog」][] の `initialFocus`)。閉じるボタンを持つ `DialogContent` では閉じるボタンが受ける

### 入力部品を操作する

- `NumberField` (ADR-0021) のロールは `spinbutton` ではなく `textbox` になる。`getByRole("textbox")` で取る

### debounce のある入力をテストする

- debounce のテストは、1 文字ずつ別の `userEvent.keyboard` で打つ。`fill` は 1 回の input、`type("abc")` は 3 文字を間を置かず送るので、どちらも debounce の欠落を検出しない (2026-09-23 に mutant で実測)
- fake timers は使わない。browser mode では、要素を受け取る locator と `userEvent` の操作が実行中に fake timer を進め、進む量は操作にかかった実時間で決まり、実行ごとに揺れる。`expect.element` も再試行の間に進める ([Vitest docs「Automatic Advancing」][])。時計の進みをテストが決められない。`userEvent.keyboard` のように要素を受け取らない操作は進めない。待ちを広げたいときは、定数を `vi.mock(import(...))` の partial mock で広げる
- 広げる定数は `number` の型注釈で宣言し、literal 型に固めない。2026-10-05 に vitest 5.0.1 で、literal 型のままだと、partial mock の factory が返す広げた値が `vi.mock` の型に合わず、`No overload matches this call` (TS2769) で落ちた

## explanation

### 合成イベントが実物からずれる理由

ユーザー操作は実イベント (Playwright / CDP 経由) だけで発火する ([Vitest docs「Interactivity API」][]: CDP か webdriver で発火し、イベントを偽装しない。[vitest-dev/vitest#5770][])。合成イベント (`element.dispatchEvent`) は使わず、同期に 2 回 dispatch する検証も書かない。

`new MouseEvent("click", { bubbles: true })` で送る合成 click は、`cancelable` が既定の false になり、`isTrusted` も false になる。実クリックと Enter 由来の click は両方 true である (2026-09-13、CDP 経由の実イベントで実測)。非 cancelable のイベントはリスナーが `preventDefault` で止められない ([MDN「Event: cancelable property」][]) ので、`aria-disabled` の submit ボタンで Base UI の `useButton` が呼ぶ `preventDefault` が効かず、form の暗黙 submit がテストでだけ通る。

合成 click を実物へ寄せるとき、参照できる実装は 3 つあり、どれも `bubbles` と `cancelable` を true にしている。`isTrusted` はどうやっても合わないので、合成 click の helper を保守する限り同じ種類のずれが入りうる。

| 参照                                                | 属性                                                                                                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [HTML Standard「fire a synthetic pointer event」][] | `HTMLElement.click()` の手順。`bubbles` と `cancelable` を true に初期化し、composed フラグを立て、`isTrusted` は false                                                                                                   |
| Playwright `locator.dispatchEvent()`                | 「Events are `composed`, `cancelable` and bubble by default」([Playwright docs「locator.dispatchEvent」][])。[Playwright docs「Actions」][] の Programmatic click は `HTMLElement.click()` の挙動を起こす手段と位置づける |
| testing-library `fireEvent.click`                   | [testing-library の `event-map.js`][] の click は `bubbles` / `cancelable` / `composed` が true、`button` は 0                                                                                                            |

同期に 2 回 dispatch すると、1 回目のハンドラが積んだ state 更新は 2 回目より前に描画されない。実イベントでは 1 回ごとに描画が済むので ([reactwg/react-18#21][] の Note「for each user-initiated event like a click or a keypress, the DOM is fully updated before the next event」)、この形を固定したテストは実装に無用の防御 (ref のフラグ) を要求する。根拠と実測は ADR-0016「二重発火は state だけで塞ぐ」が持つ。ライブラリ自身のテストも同期 2 連射を書かない。

| ライブラリ | 二重発火・disabled のテストの書き方                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base UI    | [Base UI の `Button.test.tsx`][] の `focusableWhenDisabled` は user-event の `click` と `[Space]` / `[Enter]` を送り、ハンドラが 0 回であることを見る                                                                         |
| React Aria | [React Aria の `Button.test.js`][] の `isPending` は user-event の `click` を 2 回、`tab` + `{Enter}` を 2 回送り、pending を立てた後の submit が来ないことを見る。同期 2 連射は無く、pending の描画を挟んでから 2 回目を送る |

合成イベントを要求する場面は無い (2026-09-22 実測)。理由に挙がる 2 つはどちらも合成イベントを要求しない。

- ダイアログの中の要素への click を、バックドロップが横取りする件は再現しない。ダイアログのフォームの保存とキャンセル、削除確認の確定とキャンセルを押す 4 箇所は、`locator.click()` で全件通った。registry の AlertDialog の最小構成でも、`enableAnimations()` の有無にかかわらず `.click()` が 130ms 台で通る
- `aria-disabled="true"` の要素が Playwright の enabled 判定でタイムアウトする 2 箇所は、対象に `pointer-events: none` が当たっているかで解が分かれる。`src/components/parts/choice-card.test.tsx` の対象には当たっておらず、`Checkbox` への `disabled` の転送を落とす mutant で測ると `.click()` は false red、`.click({ force: true })` は 41ms で緑になり mutant で赤になる。`src/components/parts/segmented-radio-group.test.tsx` の対象には当たっており、クリックが届かないことを `pointer-events` の assert (`expected 'auto' to be 'none'` を 97ms で捕まえる) と `aria-disabled` の assert で見る
- `pointer-events: none` の対象を click ハンドラを持つ器の上に重ねて、どちらにイベントが届くかを測った (2026-09-22)。`force` が飛ばすのは actionability の検査で、ブラウザのヒットテストは残るので、`force` のイベントは対象へ届かず下の要素へ落ちる

| 経路                             | 対象のハンドラ | 下の器のハンドラ  |
| -------------------------------- | -------------- | ----------------- |
| `.click({ force: true })`        | 0 回           | 1 回              |
| 合成 click を対象へ直接 dispatch | 1 回           | 1 回 (バブリング) |

- vitest の `Locator` (`@vitest/browser` 5.0.1) に `dispatchEvent` は無い ([Vitest docs「Locators」][])。Playwright の `locator.dispatchEvent()` を届かせる公式経路はカスタムコマンド (`BrowserCommand`) だけである ([Vitest docs「Commands」][] の Custom playwright commands)。vitest-dev/vitest の issue には `aria-disabled` / `force` / `dispatchEvent` を主題にしたものが無い (2026-09-13、`gh search issues` を 9 語で検索)

| 案                                                                | 評価                                                                                                                                                                                                 | 採否     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 実イベント (`click()` と `userEvent.keyboard`) で 2 連射する      | 実装の仕組み (描画のタイミング) をテストに書かない。[Base UI の `Button.test.tsx`][] と [React Aria の `Button.test.js`][] と同じ形。mutant で落ちることを確認済み                                   | **採用** |
| 合成イベントの間に `await Promise.resolve()` を挟む               | ブラウザが実イベント間で行う checkpoint ([HTML Standard「clean up after running script」][]) の模倣で、React の描画が microtask で流れる知識をテストに焼き込む。React 側の実装が変わると意味が変わる | 却下     |
| 合成イベントの同期 2 連射を残し、実装に ref のフラグを持つ        | 起きない事象への防御をテストが要求する形。[React docs「useFormStatus」][] の `disabled={pending}` の形から外れる (ADR-0016)                                                                          | 却下     |
| 2 回目を `click({ force: true })` で送る                          | `data-disabled:pointer-events-none` の部品では下の要素へ届き、何が止めたか分からない。キーボードなら部品自身に届く                                                                                   | 却下     |
| 合成 click で base-ui 内部のガードを見続ける                      | 守る対象が上流ライブラリの内部で、[Base UI の `Button.test.tsx`][] が同じことを見ている。このリポジトリのコードは `pointer-events` と状態属性の assert で守れる                                      | 却下     |
| カスタムコマンドで Playwright の `locator.dispatchEvent()` を呼ぶ | 公式経路だが、server 側のコマンド定義と型拡張が要る。合成イベントを使う場面が無いので不要                                                                                                            | 却下     |

### force が飛ばす検査と残る検査

`force: true` で飛ぶのは Playwright の actionability の検査の一部で、viewport 内の座標の確認とブラウザのヒットテストは残る。

- [Playwright docs「Auto-waiting」][] の Forcing actions は "non-essential actionability checks" を飛ばすと書く。中身は列挙せず、例に挙げるのは Receives Events だけである
- Enabled も飛んだ。`src/components/parts/segmented-radio-group.tsx` の disabled の項目 (`aria-disabled="true"`) へ送ると、`.click()` は enabled の待ちで timeout まで返らず、`.click({ force: true })` は 30ms で返った (2026-10-02、`@vitest/browser` 5.0.1 と Playwright 1.63.0)
- Visible と Stable は docs では未確認である。[`playwright-core` の `server/dom.ts`][] の `_performPointerAction` は、`force` のとき visible / enabled / stable の待ちと、Playwright 側の hit target の確認 (Receives Events の検査) を飛ばしていた (2026-09-30 に playwright-core 1.63.0 のソースを読み取った)
- viewport 内の座標の確認は [Playwright docs「Auto-waiting」][] の条件の定義に無く、同じ `_performPointerAction` が `force` でも行っていた (2026-09-30 に playwright-core 1.63.0 のソースを読み取った。公式 docs では未確認)。animation を戻したテストで、スライドインの途中の要素が "Element is outside of the viewport" で落ちるのはこのためである
- ブラウザのヒットテストも残る。`pointer-events: none` の対象へ `force` で送ったイベントが下の要素へ落ちる実測は「合成イベントが実物からずれる理由」にある

### `sr-only` の文字が落ちる検査

`sr-only` の文字は 1px の箱を持つので、[Playwright docs「Auto-waiting」][] の Visible の定義 (non-empty bounding box) を満たす。Tailwind 4.3.5 の `sr-only` の span へ `.click()` を送ると、落ちたのは Visible ではなく、置き場所で決まる次の検査だった (2026-11-24 に、このテンプレートの元にした公開のテンプレート (tanstack-start-template) で、Playwright 1.65.0 の Chromium 158.0.8127.18 と `@vitest/browser` 5.1.0 を使って測った。このリポジトリの Playwright・`@vitest/browser`・Tailwind の版は同じである)。

| 置き場所                                                              | 結果                                         | Call log の文                            |
| --------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| padding を持つ div の中 (矩形が viewport の内側)                      | hit target の確認 (Receives Events) で落ちる | `<div>…</div> intercepts pointer events` |
| `<label>` の中 (checkbox と並べる)                                    | 同上                                         | `<div>…</div> intercepts pointer events` |
| viewport の左上に接する div の中 (矩形が (-1, -1) から (0, 0))        | viewport 内の座標の確認で落ちる              | `element is outside of the viewport`     |
| `<button>` の中                                                       | 通る                                         | なし                                     |
| viewport の左上に接する `<button>` の中 (矩形が (-1, -1) から (0, 0)) | viewport 内の座標の確認で落ちる              | `element is outside of the viewport`     |

- clip で切られた文字の span は、クリックの座標の hit target にならず、下の div が hit target になった
- button の中で通るのは、Playwright が hit target を確かめる前に、対象を最も近い `button, [role=button], a, [role=link]` へ寄せるためである ([`injected` の `injectedScript.ts`][] の `setupHitTargetInterceptor` が `retarget(node, 'button-link')` を呼んでいた。2026-11-24 に 1.65.0 のソースを読み取った。[Playwright docs「Auto-waiting」][] では未確認)。寄せるのは hit target の確認だけで、viewport 内の座標の確認は文字の span 自身の矩形で行うので、viewport の端では button の中でも落ちた。同じ button を `getByRole("button", { name })` で掴むと通った (同日)。寄せる先のうち測ったのは `<button>` だけで、`[role=button]`、`<a>`、`[role=link]` の中は測っていない
- viewport の端で落ちる確認は、[Playwright docs「Auto-waiting」][] の条件の定義に無い viewport 内の座標の確認である (「force が飛ばす検査と残る検査」)
- `.click({ force: true })` は、div の中ではエラー無く返り、click は文字の span ではなく下の div に届いた。viewport の端では `force` でも `Element is outside of the viewport` で落ちた (同日)

### modal の外の要素が落ちる検査

modal の popup を開いている間、popup の外の要素への `.click()` は、hit target の確認 (Receives Events) で落ちた (2026-11-24 に、このテンプレートの元にした公開のテンプレート (tanstack-start-template) で、Playwright 1.65.0 と `@base-ui/react` 1.9.0 を使い、Dialog と AlertDialog を開いて測った。このリポジトリの版と、`src/components/ui/dialog.tsx`・`alert-dialog.tsx` のソースは同じである)。

- hit target になったのは、`src/components/ui/dialog.tsx` と `alert-dialog.tsx` の Viewport (Base UI の `Dialog.Viewport` と `AlertDialog.Viewport`) である。`popupViewportLayout` で画面全体を覆う。Dialog の Call log は `<div … data-slot="dialog-viewport" …>…</div> from <div … data-slot="dialog-portal">…</div> subtree intercepts pointer events` で、AlertDialog では `data-slot` が `alert-dialog-viewport` と `alert-dialog-portal` だった
- Not Inert の検査では落ちていない。Dialog では、外の要素の祖先は `aria-hidden` と `data-base-ui-inert` を持ち、`inert` 属性は持たなかった
- `.click({ force: true })` では、Dialog と AlertDialog のどちらでも外の要素のハンドラは呼ばれなかった。click が Viewport に届いたことを確かめたのは Dialog だけである。Dialog では Base UI が `onOpenChange` を `reason` が `outside-press` で呼んで閉じ、閉じたあとの `.click()` は通った。AlertDialog が閉じたかは見ていない
- ダイアログの中の要素への click は横取りされない (「合成イベントが実物からずれる理由」)

### popup の初期 focus が遅れて当たる理由

Base UI の `FloatingFocusManager` (Dialog、Drawer、Popover、Menu、Select、Combobox の popup が使う) は、開いたときの focus を `enqueueFocus` で `requestAnimationFrame` の次のフレームに当てていた (`floating-ui-react/utils/enqueueFocus.js`。1.8.0 は 2026-10-10、1.9.0 は 2026-10-31 に確認)。`open` を渡して `render()` した直後は、focus はまだ popup に無く body にある (2026-10-10 に実測)。その間に送ったキーは popup の外 (開く操作をした要素か body) に当たる。描画を待つ assert (`expect.element(...).toBeInViewport()` など) を挟んだテストでは、15 回とも、その assert が通った時点で focus は届いていた (2026-10-10、alert-dialog と dialog で実測)。CPU を絞ると届かないことがある。テストの process を `taskpolicy -b` で走らせると、ルートのダイアログの入力欄の `toHaveValue` が通った時点で focus がまだ開く操作をした要素にあり、20 回中 2 回、描画から 110〜150ms 経っても届いていなかった (2026-10-31、`@base-ui/react` 1.9.0 で実測)。focus の位置で結果が変わる操作の前には、前提を `toHaveFocus` の assert として書く。

2026-10-10 に読んだ `@base-ui/react` 1.8.0 では、当てる直前に focus がすでに popup の中へ移っていれば当てていなかった (`FloatingFocusManager` の `shouldFocus`)。テストが click や `focus()` で中へ focus を移したあとは、待たずにキーを送れる。Escape は `useDismiss` が document の keydown で受けるので、focus の位置に依らない。

### animation を無効にして走らせる理由

ブラウザテストは animation を無効にした状態を既定にし、閉じかけの popup が残る窓そのものを検証するテストだけが自分のテストの間だけ animation を戻す。popup を閉じた後の a11y 検査は unmount を待ってから行う。

確認ダイアログで一覧の行を削除し、行が busy になることを見るテストが、CI (GitHub Actions) でだけ落ちた (2026-09-14)。axe の incomplete に Base UI の focus guard (`aria-hidden-focus`) と確認ダイアログの見出し (`heading-order`) が出ていた。確定でダイアログを閉じた直後に `document.body` を検査しており、閉じかけの popup が animate-out (`duration-100`) の間だけ mount されたまま残る窓に検査が落ちていた。

この窓は乱数ではない。Base UI は閉じた popup を `element.getAnimations()` の完了まで mount し続ける ([Base UI docs「Animation」][])。その間、focus guard は `aria-hidden="true"` + `tabindex="0"` のまま、行は `aria-hidden` 配下のまま、`onOpenChangeComplete` は未発火のままである。検査がこの窓の内側に落ちるか外側に落ちるかは実行環境の速さで決まり、遅い CI ほど内側に落ちる。

| 出典                                                                               | 内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [mui/base-ui#5519][] (2026-08-17)                                                  | Combobox の exit animation 中に focus guard が focusable のまま残り、axe が `aria-hidden-focus` を出す。「DOM の状態は animation の間は決定的で、scan が窓の内外どちらに落ちるかで断続的に見えるだけ」                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [mui/base-ui#5537][] (2026-08-19 作成、2026-09-14 時点で未マージ)                  | メンテナによる修正。閉じかけの popup に `inert` を付けて a11y tree と focus 順から外す。`heading-order` の incomplete は残りうる                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [dequelabs/axe-core#4832][] (open)                                                 | floating-ui 系の focus guard を `aria-hidden-focus` が誤検出する。heuristics の更新待ち                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [Base UI の `global.d.ts`][] / [Base UI の `internals/useAnimationsFinished.ts`][] | `globalThis.BASE_UI_ANIMATIONS_DISABLED` が `true` の間、animation の完了を待たずに完了コールバックを即実行する。JSDoc「When `true`, disables animation-related code, even if supported by the runtime environment」                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [Base UI の `test/setupVitest.ts`][] / [Base UI の `ComboboxRoot.test.tsx`][]      | 自身のテスト基盤で同フラグを既定 `true` にし、animation を検証するテストだけ `false` へ戻して `onTestFinished` で復元する                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| [Vitest docs「Configuring Playwright」][]                                          | `contextOptions` は `browser.newContext` へ素通しになる。context を作る単位は docs と実物で食い違う。docs の contextOptions の節は "Vitest creates a new context for every test file" と書くが、2026-09-30 に読んだ v5.0.1 のソースは、session ごとに 1 つの context を作って使い回し ([`@vitest/browser-playwright` の `playwright.ts`][] の `createContext`)、1 つの session が複数のファイルを順に走らせていた ([Vitest の `pools/browser.ts`][] の `runNextTest`)。実測もソースと同じで、このリポジトリの browser project を `--maxWorkers=1` で 2 ファイル走らせると、2 つ目のファイルは 1 つ目と同じ `browserContextId` を持ち、1 つ目が書いた `localStorage` を読んだ (2026-09-30、vitest 5.0.1)。ここでは実測とソースを根拠にする。`reducedMotion: "reduce"` でメディア機能を偽装できる ([Playwright docs「browser.newContext」][] の reducedMotion) |
| [Vitest docs「retry」][]、[Vitest docs「TestCase」][]                              | `retry` は全体 / test 単位 / `condition` で絞れる。retry 後に通ったテストは `TestDiagnostic.flaky` で拾える                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

既定は `src/test/browser/browser-setup.tsx` の `beforeEach` が `src/test/browser/animations.ts` の `disableAnimations()` を毎テスト呼んで作る。`globalThis.BASE_UI_ANIMATIONS_DISABLED = true` で閉じた popup は animate-out を待たずに unmount し、`document.head` へ注入する停止用の CSS が、CSS の animation / transition の時間と遅延を 0 秒にする。本番の CSS には依存しない。

| 案                                                                         | 評価                                                                                                                                                                                                                                                                                                              | 採否     |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Base UI のフラグで animation を無効にし、必要なテストだけ戻す              | 窓そのものが消える。Base UI 自身のテスト基盤と同じ形で、per-test で戻す前例もある。影響は Base UI の unmount 待ちに限られ、tw-animate-css の enter や rect 実測には及ばない                                                                                                                                       | **採用** |
| テスト専用の停止用 CSS を注入する                                          | [Vitest docs「Visual Regression Testing」][] の「Disable animations」が挙げる形 (setup から `*` の duration と delay を `0s !important`)。テストの条件が本番の CSS から独立する。`beforeEach` が入れ、`enableAnimations()` が外す。rect 実測は `expect.poll` の中で読むので、enter animation を走らせる理由が無い | **採用** |
| `prefers-reduced-motion: reduce` をエミュレートし、本番の CSS に止めさせる | テストの条件が本番の reduced motion の扱いに縛られ、本番側を変えるとテストの前提が崩れる                                                                                                                                                                                                                          | 却下     |
| 検査の順序だけを規範化する (unmount を待ってから axe)                      | 根本の窓が残り、書き忘れると同じ形で再発する。採用案の補助として規範には残す                                                                                                                                                                                                                                      | 補助     |
| vitest の `retry` で吸収する                                               | 原因を消さず、失敗が隠れる。入れるなら flaky を可視化する reporter とセットで、別途判断する                                                                                                                                                                                                                       | 却下     |
| 上流 ([mui/base-ui#5537][]、[dequelabs/axe-core#4832][]) を待つ            | 時期が未定。[mui/base-ui#5537][] が入っても `heading-order` の incomplete は残りうる                                                                                                                                                                                                                              | 却下     |

- ブラウザテストは本番と違い animation を待たず、CSS の transition / animation も 0 秒の条件で走る。閉じかけの popup の挙動を守るテストは `enableAnimations()` を明示し、animation ありの条件で走っていることが本文から読めるようにする
- `getAnimations()` の完了を待つ helper は置かない。待つ側の形は [MDN「Animation: finished property」][] の例そのものだが、観測の前に止める側 ([Playwright docs「page.screenshot」][] の `animations: "disabled"`、Chromatic の最終フレーム停止) が主流で、待つ helper に直接の先行例は無い
- 二重発火の dedupe のテストは animate-out の窓を踏む必要があるため、animation を戻して走らせる

### animation を戻す経路

`enableAnimations()` は、外したフラグと停止用の CSS を戻す処理を `onTestFinished` に登録する。[Vitest docs「Hooks」][] の onTestFinished は "This hook is always called after the test has finished running" で、使い回す処理の中で後始末を登録する例 (`getTestDb`) を挙げている。Base UI 自身のテストも、フラグを `false` にしたテストで文脈の `onTestFinished` により `true` へ戻す ([Base UI の `ComboboxRoot.test.tsx`][])。

| 案                                                                          | 評価                                                                                                                                                                                                                                                                                                                                                                     | 採否     |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 次のテストの `beforeEach` (`disableAnimations()`) が立て直すのに任せる      | `--no-isolate` では、ファイルの最後のテストが外した状態が、次のファイルのモジュール評価と `beforeAll` に残る。`--no-isolate --no-file-parallelism` で、最後のテストが `enableAnimations()` を呼ぶファイルの次に、モジュールの最上位と `beforeAll` でフラグと style を読むファイルを走らせると、どちらでもフラグが `false` で style が無かった (vitest 5.0.1、2026-10-04) | 却下     |
| `enableAnimations()` の中で `onTestFinished(disableAnimations)` を登録する  | 同じ条件で、どちらでもフラグが `true` で style があった (同日)。外す行と戻す登録が 1 つの関数に並ぶ                                                                                                                                                                                                                                                                      | **採用** |
| `browser-setup.tsx` の `afterEach` で `disableAnimations()` を呼ぶ          | 戻る。[Base UI の `test/setupVitest.ts`][] は setup の `afterEach` でフラグを戻し、テストごとの `onTestFinished` と両方を持つ。この形だけにすると、外す処理と戻す処理が別のファイルに分かれ、`enableAnimations()` を読んでも戻ることが分からない。両方を持つと、同じ戻しが 2 箇所に割れる                                                                                | 却下     |
| フラグを `vi.stubGlobal` で差し替え、設定と setup の `afterEach` に戻させる | 停止用の CSS は `vi.stubGlobal` では戻らず、CSS の戻しに別の経路が要る。戻し方が 2 つに割れる                                                                                                                                                                                                                                                                            | 却下     |

- `browser-setup.tsx` の `beforeEach` は残す。最初のテストの前に既定を立てるのはこの hook だけである
- 登録には import した `onTestFinished` を使い、文脈の `onTestFinished` を引数で受けない。文脈が要るのは並行のテストで ([Vitest docs「Hooks」][] の warning)、`enableAnimations()` は page 全体を変えるので並行のテストでは呼ばない
- マウス位置の戻しは `onTestFinished` に移さない。ほとんどの操作がマウスを動かし、戻しを登録する呼び出しが無い。`browser-setup.tsx` の `beforeEach` が毎テスト `parkMouse()` で退避する

## 出典

本文の出典の名前がリンクになっている。名前と URL の対応は、この節のソースにあるリンクの定義が持つ。Vitest は 5.0.1 (「Automatic Advancing」だけは 5.1.0)、Playwright docs「Auto-waiting」は 1.65.0 に固定した版を指す。Playwright のソースは、`server/dom.ts` を 1.63.0、`injectedScript.ts` を 1.65.0 に固定した版で指す。

本文は引かないが、調べたときに読んだもの:

- [scirexs/svseeds-ui「userEvent.click is a no-op on aria-disabled elements」][] (vitest-browser-svelte で `aria-disabled="true"` の要素に `userEvent.click` が届かず、合成 click の helper で代える例)

[Playwright docs「Auto-waiting」]: https://github.com/microsoft/playwright/blob/v1.65.0/docs/src/actionability.md
[Vitest docs「userEvent.wheel」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/browser/interactivity.md#usereventwheel-410-userevent-wheel
[Playwright docs「mouse.wheel」]: https://playwright.dev/docs/api/class-mouse#mouse-wheel
[Vitest docs「Automatic Advancing」]: https://github.com/vitest-dev/vitest/blob/v5.1.0/docs/guide/mocking/timers.md#automatic-advancing
[Vitest docs「Interactivity API」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/browser/interactivity.md
[vitest-dev/vitest#5770]: https://github.com/vitest-dev/vitest/issues/5770
[MDN「Event: cancelable property」]: https://developer.mozilla.org/en-US/docs/Web/API/Event/cancelable
[Base UI docs「Alert Dialog」]: https://base-ui.com/react/components/alert-dialog
[HTML Standard「fire a synthetic pointer event」]: https://html.spec.whatwg.org/multipage/webappapis.html#fire-a-synthetic-pointer-event
[Playwright docs「locator.dispatchEvent」]: https://playwright.dev/docs/api/class-locator#locator-dispatch-event
[Playwright docs「Actions」]: https://playwright.dev/docs/input#programmatic-click
[testing-library の `event-map.js`]: https://github.com/testing-library/dom-testing-library/blob/e395d5b8ecd4ec95cc02540ddcf16571ecd33e0f/src/event-map.js
[reactwg/react-18#21]: https://github.com/reactwg/react-18/discussions/21
[Base UI の `Button.test.tsx`]: https://github.com/mui/base-ui/blob/a4f5e0ed25575f4abe94bec08bac50903085b034/packages/react/src/button/Button.test.tsx
[React Aria の `Button.test.js`]: https://github.com/adobe/react-spectrum/blob/4693fcc844a341107e7dd26fe456edb1e269e44c/packages/react-aria-components/test/Button.test.js
[Vitest docs「Locators」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/browser/locators.md
[Vitest docs「Commands」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/browser/commands.md
[HTML Standard「clean up after running script」]: https://html.spec.whatwg.org/multipage/webappapis.html#clean-up-after-running-script
[React docs「useFormStatus」]: https://react.dev/reference/react-dom/hooks/useFormStatus
[`playwright-core` の `server/dom.ts`]: https://github.com/microsoft/playwright/blob/v1.63.0/packages/playwright-core/src/server/dom.ts
[`injected` の `injectedScript.ts`]: https://github.com/microsoft/playwright/blob/v1.65.0/packages/injected/src/injectedScript.ts
[Base UI docs「Animation」]: https://base-ui.com/react/handbook/animation
[Web Animations「update animations and send events」]: https://www.w3.org/TR/web-animations-1/#update-animations-and-send-events
[Web Animations「The Animatable interface mixin」]: https://www.w3.org/TR/web-animations-1/#the-animatable-interface-mixin
[mui/base-ui#5519]: https://github.com/mui/base-ui/issues/5519
[mui/base-ui#5537]: https://github.com/mui/base-ui/pull/5537
[dequelabs/axe-core#4832]: https://github.com/dequelabs/axe-core/issues/4832
[Base UI の `global.d.ts`]: https://github.com/mui/base-ui/blob/v1.8.0/packages/react/src/global.d.ts
[Base UI の `internals/useAnimationsFinished.ts`]: https://github.com/mui/base-ui/blob/v1.8.0/packages/react/src/internals/useAnimationsFinished.ts
[Base UI の `test/setupVitest.ts`]: https://github.com/mui/base-ui/blob/a4f5e0ed25575f4abe94bec08bac50903085b034/test/setupVitest.ts
[Base UI の `ComboboxRoot.test.tsx`]: https://github.com/mui/base-ui/blob/v1.8.0/packages/react/src/combobox/root/ComboboxRoot.test.tsx
[Vitest docs「Configuring Playwright」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/config/browser/playwright.md
[`@vitest/browser-playwright` の `playwright.ts`]: https://github.com/vitest-dev/vitest/blob/v5.0.1/packages/browser-playwright/src/playwright.ts
[Vitest の `pools/browser.ts`]: https://github.com/vitest-dev/vitest/blob/v5.0.1/packages/vitest/src/node/pools/browser.ts
[Playwright docs「browser.newContext」]: https://playwright.dev/docs/api/class-browser#browser-new-context
[Vitest docs「retry」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/config/retry.md
[Vitest docs「TestCase」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/advanced/test-case.md
[Vitest docs「Hooks」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/api/hooks.md#ontestfinished
[Vitest docs「Visual Regression Testing」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/guide/browser/visual-regression-testing.md#disable-animations
[MDN「Animation: finished property」]: https://developer.mozilla.org/en-US/docs/Web/API/Animation/finished
[Playwright docs「page.screenshot」]: https://playwright.dev/docs/api/class-page#page-screenshot
[scirexs/svseeds-ui「userEvent.click is a no-op on aria-disabled elements」]: https://github.com/scirexs/svseeds-ui/blob/e90a449a29ca8eaf0cababd0bdbd9ace444b741e/.ws/knowledge/vitest-browser-userevent-skips-aria-disabled.md
