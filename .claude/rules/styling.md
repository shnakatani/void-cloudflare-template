---
paths:
  - "src/**/*.tsx"
  - "pages/**/*.tsx"
  - "routes/**/*.tsx"
  - "middleware/**/*.tsx"
  - "crons/**/*.tsx"
  - "queues/**/*.tsx"
  - "db/**/*.tsx"
  - "email/**/*.tsx"
  - "durable-objects/**/*.tsx"
  - "tests/**/*.tsx"
  - "src/**/*.css"
  - "pages/**/*.css"
  - "routes/**/*.css"
  - "middleware/**/*.css"
  - "crons/**/*.css"
  - "queues/**/*.css"
  - "db/**/*.css"
  - "email/**/*.css"
  - "durable-objects/**/*.css"
  - ".storybook/**"
---

# スタイリング規約

## 色は semantic token のみ

palette 色・任意値・SVG 属性への色の直書きは lint (`shadcn/no-raw-colors`、`shadcn/no-arbitrary-values`) が止める。直し方:

- semantic token を使う。淡色ハイライトは `bg-primary/10` のような opacity variant、SVG の `fill` / `stroke` は `currentColor` か token (`docs/guides/styling-and-tokens.md`「色を当てる」)
- 新しい「意味のある色」は `src/styles.css` の `:root` / `.dark` に CSS 変数を定義してから使う。露出は下表で選び、値は ADR-0024 の段に乗せる
- `var(--...)` だけを材料にした `color-mix()` は、行単位で `no-arbitrary-values` を抑制して書き、`ui/` で rule を off にしない。off にすると `ui/` に入る任意値の色を拾う経路が無くなる (ADR-0023)
- 破壊操作のボタンは、テキストでもアイコンでも `variant="destructive"` にし、アイコンだけなら `size="icon*"` を合わせる。hover だけの着色は touch 環境で出ない (`docs/guides/styling-and-tokens.md`「色を当てる」)
- `src/styles.css` の `@theme` (`--color-*: initial`) は import より後ろ、`@theme inline` より前に置く。後ろへ動かすと semantic token まで消える (`docs/guides/styling-and-tokens.md`「色を当てる」)
- 比を測るときは `vp run contrast` を使う。トークンで動く比は文書やコメントへ書き写さない。判断の根拠を兼ねる比は日付を添えて残す (`docs/guides/styling-and-tokens.md`「残す数値と落とす数値」、ADR-0001)
- コントラストは文字 4.5:1 (大きな文字は 3:1)、UI 部品と状態を見分けるのに要る部分と、内容の理解に要る図形の部分は 3:1。対象外は各 SC の例外に限る。dark は light と別に測る。opacity variant は下地との合成で比が変わるので、下地ごと重ねて測る (`docs/guides/styling-and-tokens.md`「比を測る」)
- トークンの値を変えるときは palette の段 (`node_modules/tailwindcss/theme.css`) に乗せる。閾値を跨ぐ最小値は採らない。例外は `--placeholder` で、2 つの閾値に挟まれた帯に base color (mist) の段が乗らないので、段の間の帯の中ほどに置く (ADR-0024、ADR-0025)
- 色だけで情報を伝えない。アイコンかテキストを併用し、アイコンだけが伝えるなら `aria-hidden` にして `sr-only` の文字を添える (`docs/guides/accessibility.md`「色以外の手がかりを併せる」)

Why: token 経由なら dark mode 対応とデザイン変更が `styles.css` の変更だけで完結する。

### 新しい色の露出のさせ方

判定は「誤った当て方を誘う既存の書き方があるか」。閾値を割る組み合わせが在ること自体は理由にならない (ADR-0024)。

| 誤用を誘う既存の形 | 露出                               | 例                         |
| ------------------ | ---------------------------------- | -------------------------- |
| 無い               | `@theme inline` で token 化        | `--destructive-surface`    |
| 在る               | `:root` だけ + `@utility` の当て口 | `--placeholder` (ADR-0025) |

## typography 階層

文字の大きさと太さは次の表から役割で選ぶ (`docs/guides/styling-and-tokens.md`「文字の階層を選ぶ」)。

| レベル                       | クラス                    |
| ---------------------------- | ------------------------- |
| ページ見出し                 | `text-lg font-semibold`   |
| セクション見出し             | `text-base font-semibold` |
| 本文・フォームラベル         | `text-base` / `text-sm`   |
| 補足・タイムスタンプ・バッジ | `text-xs` 可              |

- ページ見出しは `PageHeader` (`page-header.tsx`)、カードの中は `CardPageTitle` (`page-title.tsx`) で描き、class を書き直さない (`docs/guides/styling-and-tokens.md`「文字の階層を選ぶ」)
- 本文に `text-xs` を使わない (タブレット可読性)。ページ見出しとセクション見出しを同サイズにしない (階層が消える) (`docs/guides/styling-and-tokens.md`「文字の階層を選ぶ」)

## spacing 基準

間隔の表現手法は shadcn skill に従い、`space-x-*` / `space-y-*` ではなく `gap-*` で書く。本節は値と、skill を狭める追加規定を持つ (`docs/guides/styling-and-tokens.md`「兄弟の間隔を親の gap に置く」)。

- 兄弟の間隔を子の margin (`mb-*` / `mt-*` 等) で作らない。親の `gap-*` に置く。skill は `mt-4` を可例に挙げるが、兄弟の間隔に限りここで禁止する (`docs/guides/styling-and-tokens.md`「兄弟の間隔を親の gap に置く」)
- 機械強制は無いのでレビューで見る。例外は「親の gap で表現できない箇所」に挙げたものだけ
- registry 内部の間隔 (Dialog や Card の padding、`Field` 系の間隔) は registry の既定を基準にし、下の表に写さない (`docs/guides/styling-and-tokens.md`「間隔の値を選ぶ」)
- 表の値はこのアプリで決めた値で、変えるときは画面で実測して表を書き換える (`docs/guides/styling-and-tokens.md`「間隔の値を選ぶ」)

| 対象               | 値      |
| ------------------ | ------- |
| ページ本体 padding | `p-4`   |
| ページ本体の縦積み | `gap-4` |
| リスト行間         | `gap-2` |

- ページ本体の `p-4` はページ直下のコンテナに掛ける。全画面センタリングのページは対象外 (`docs/guides/styling-and-tokens.md`「間隔の値を選ぶ」)
- 表にない値を使う前に「意味が違うのか、単なる揺れか」を問う。同じ意味なら表の値に合わせる (`docs/guides/styling-and-tokens.md`「間隔の値を選ぶ」)
- 別の体系 (1 画面に収める縦予算など) を持つ画面を足すときは、表の対象外と明記し、値の根拠を実装近傍に書く (`docs/guides/styling-and-tokens.md`「間隔の値を選ぶ」)
- registry の既定から値を変えるときは、まず公式の推奨へ合わせ、実機で見てから判断し、理由を実装近傍に書く (ADR-0020)

### 公式のノブ

打ち消しクラスを積む前に、公式が用意したノブを探す (`docs/guides/registry.md`「公式のノブを先に探す」)。

| やりたいこと                      | 使うもの                                          |
| --------------------------------- | ------------------------------------------------- |
| Card の余白を詰める・広げる       | `--card-spacing` (`size` prop でも切り替わる)     |
| Card 内の要素をカード端まで広げる | `-mx-(--card-spacing)` (フッター直上は `-mb-` も) |
| ヘッダー帯の右側にボタンを置く    | `CardAction` (`ml-auto` や flex 化は要らない)     |
| ScrollArea のフォーカス指標を保つ | `scroll-area-focus-outline` (`styles.css`)        |

- ui 部品の見た目を変えるときは、既定か公式のノブ → `ui/` の variant → 素の要素で包む → contract の順に選ぶ。contract は部品の名前で全ファイルに効くので、値をそろえたい見た目に使わない (`docs/guides/styling-and-tokens.md`「部品の見た目を変える」)
- `ScrollArea` の内側の余白は中身の要素に書く。lint が余白を止めたときに案内する margin と親の gap は外側の直し方で、内側の余白には使えない (`docs/guides/styling-and-tokens.md`「部品の見た目を変える」)
- `--card-spacing` を 0 にして inset ごと消さない。`-mx-(--card-spacing)` が 0 に解決されて無言で効かなくなる (`docs/guides/registry.md`「公式のノブを先に探す」)
- `scroll-area-focus-outline` は Root が `overflow-hidden` を持つか Viewport に mask が乗るときに当てる。registry の focus ring が消える (`docs/guides/registry.md`「公式のノブを先に探す」)
- 背景を持つスクロール領域は器と中身の両方へ背景を置く。器だけだと axe が背景を解決できず、中身だけだとバーの余白が地のまま残る (`docs/guides/registry.md`「公式のノブを先に探す」)
- `ScrollArea` のバー幅の余白を降りるのは `ui/` の部品の中だけにし (実例は `ui/dialog.tsx` の `DialogScrollBody`)、`ui/` の外で要るなら `ui/` の部品を使うか足す (`docs/guides/registry.md`「公式のノブを先に探す」)
- `<ScrollBar orientation="horizontal" />` を消費側で合成しない。`ScrollArea` が横のバーも描くので、足すと横バーが 2 本になる (`docs/guides/registry.md`「公式のノブを先に探す」)

### 親の gap で表現できない箇所

子の margin で兄弟の間隔を作ってよい例外。増やすときは実装近傍にも同じ理由を書く (`docs/guides/styling-and-tokens.md`「兄弟の間隔を親の gap に置く」)。

- `src/components/ui/` (registry 素) は対象外。`FieldLegend` の `mb-3` のように registry 自身が margin で取る間隔は消費側で上書きしない (`docs/guides/styling-and-tokens.md`「兄弟の間隔を親の gap に置く」)

### 内部スクロールを持つダイアログの組み方

- 恒常的に viewport 高を超えるダイアログは本文を `DialogScrollBody` (`ui/dialog.tsx`) で包み、本文だけをスクロールさせる (`docs/guides/forms-and-inputs.md`「高さのあるダイアログを組む」)
- 見出し・本文・フッターは器の子として同じ深さに並べる。器はフォームを持つなら `ActionDialogContent` (`action/dialog.tsx`)、持たないなら `DialogContent`。間に box を挟むと Popup の gap と内部スクロールが効かない (`docs/guides/forms-and-inputs.md`「高さのあるダイアログを組む」)
- form を `DialogContent` の外に置かない。Portal で送信ボタンが form の外へ出て送信が起きない (`docs/guides/forms-and-inputs.md`「フォームを `DialogContent` の中に置く理由」)
- フッターは `DialogScrollBody` の後ろに置き、本文の中へ入れない (`docs/guides/forms-and-inputs.md`「高さのあるダイアログを組む」)
- 見出しと X ボタンを sticky にしない。内部スクロールと 2 つの固定機構が重なり、どちらが効いているか実測しないと分からなくなる (`docs/guides/forms-and-inputs.md`「高さのあるダイアログを組む」)
- 本文の余白は `DialogScrollBody` が持つ。消費側で padding を足さない。スクロール領域の内側に余白が無いと、端の要素の ring が境界で切れる (`docs/guides/forms-and-inputs.md`「高さのあるダイアログを組む」)
- `Textarea` に高さの上限 (`max-h-*`) を足さない。中身の高さまで伸ばし、スクロールは `DialogScrollBody` に任せる。上限を付けると欄の中と本文のスクロールが入れ子になる (`docs/guides/forms-and-inputs.md`「複数行の入力欄を組む」)

## 状態表示

- 項目 (行、`StaleContent`、ボタン) に `aria-busy` を付けない。JAWS が要素ごと読み飛ばす (ADR-0026)
- ボタン内の送信中表示は `Spinner` (Skeleton にしない)。使う側は必ず `aria-hidden` を渡し、状態は `aria-disabled` で持つ (ADR-0026)
- ボタンの children に `Spinner` を並べない。`PendingLabel` で label に重ねる (Action 層の部品と `ButtonLink` の `isPending` が使う)。並べると pending の間だけボタンが広がる (ADR-0042)
- データなしは `Empty` で組み、何が無いか (`EmptyTitle`) と次に取れる操作 (`EmptyContent` のボタンか、`EmptyDescription` で操作の場所を案内) をそろえる (`docs/guides/lists-and-search.md`「空状態を出す」)
- 状態による見た目の分岐は、1 箇所なら `cn()` + 三項で書く。同型の分岐が 2 箇所以上に重なったら、ui 部品自身の見た目なら手段を「部品の見た目を変える」の表で選び、`ui/` の外の見た目なら部品に切り出す。切り出した部品の中では `cva` で自分の prop の見た目を分けてよい (`docs/guides/styling-and-tokens.md`「外見を層の外へ配る」)
- `ui/` の外で定義した `cva` の戻り値を export して他のファイルから呼ばない。見た目を他のファイルと共有するなら部品として切り出す (`docs/guides/styling-and-tokens.md`「外見を層の外へ配る」)
- `ui/` の variant 関数 (`buttonVariants` など) に class を書き足すときは `cn(buttonVariants(...), "...")` の引数に書き、`className` キーに書かない。キーの値は lint に読まれない (`docs/guides/lint/tailwind-and-shadcn.md`「`ui/` の variant 関数を外で呼ぶ」)

## 操作できる要素の組み方

- ボタンの見た目のリンクは `ButtonLink` で組み、`Button` の `render` でリンクを描かない。ボタンの見た目のリンクを部品の `render` に渡すときも `ButtonLink` を渡す。無効にするときは `disabled` を渡し、無効のボタンに描き替えない。描き替えると、解けたときに focus が `<body>` へ落ちる (`docs/guides/styling-and-tokens.md`「外見を層の外へ配る」)
- `Link` を描く部品 (`Link`、`ButtonLink`) を部品の `render` に渡すときは `prefetch="visible"` を付けない (`SidebarMenuButton` の `render` に `Link` を渡す形も当たる)。先読みが起きず、何も報告されない (`docs/guides/styling-and-tokens.md`「外見を層の外へ配る」)
- 段落に区切って書く長さの文字列 (本文、説明) は改行を許し、`FormTextareaField` (`form-fields.tsx`) で受け、表示では `whitespace-pre-wrap` で改行を保つ。`type="text"` の input は値から改行を取り除き、`whitespace-normal` は改行を空白にまとめる (`docs/guides/forms-and-inputs.md`「複数行の入力欄を組む」)
- input の上に疑似要素や別の要素を重ねて hit 領域を広げない。重なった要素が pointer を受け、本体がクリックを受け取れなくなる (`docs/guides/forms-and-inputs.md`「入力欄の周りに要素を置く」)
- checkbox 行を素の `<label>` や手書きの `role="group"` で組まない。複数選択の既定は `FieldSet` + `FieldLegend` の中の `FieldGroup data-slot="checkbox-group"` に `Field orientation="horizontal"` の行を並べる形。`FieldLegend` がまとまりの名前になり、行間は registry の間隔に寄る (`docs/guides/forms-and-inputs.md`「入力欄の周りに要素を置く」)
- 選択肢ごとに補足 (状態のバッジなど) を添える場面と、選択が画面の主役の場面は、`ChoiceCardList` / `ChoiceCard` (`choice-card.tsx`) でカード状の選択面を組み、`FieldLabel` で `Field` を包む形を手書きしない。説明文は `description` に、補足は `trailing` に渡し、行を見分ける識別子は `label` に含める。補足の表示の条件は呼び出し側で書き、条件で null を返す部品を渡さない。`id` の採番、disabled の行の cursor、checkbox の名前をタイトルに絞り説明文と補足を説明に結ぶことを部品が持つ (`docs/guides/forms-and-inputs.md`「入力欄の周りに要素を置く」)
- 複数選択のまとまりの中の行の `FieldLabel` には `weight="normal"` を渡す。公式の例が付ける `className="font-normal"` は `ui/` の外では `no-restyle` が止めるので、`ui/field.tsx` の variant で書く (`docs/guides/forms-and-inputs.md`「複数選択の形を場面で分ける理由」)
- 単独の checkbox は `Field orientation="horizontal"` (`Checkbox id` + `FieldLabel htmlFor`) で組み、ラベルに className も `weight` も渡さない (`docs/guides/forms-and-inputs.md`「入力欄の周りに要素を置く」)
- `table-fixed` + `min-w-[N]` を持つ部品は境界 viewport (N 直下) でも実測する。広い幅だけで測ると狭幅で列幅が無言で最小化する (`docs/guides/styling-and-tokens.md`「列幅の決まる部品を測る」)
- 行を消す確認は `DeleteConfirmDialog` で組み、`fallbackFocusRef` にページの要素 (一覧への追加ボタンなど) を渡す。確定のあと、フォーカスが消える行と一緒に body へ落ちないよう、部品が次の行へ移す (`docs/guides/lists-and-search.md`「行を消したあとのフォーカスを移す」)
- `DialogContent` / `SheetContent` の X ボタン (`showCloseButton`) を消すときは、キャンセルボタン (`DialogClose` など) を tab 順に置く。tab 順に閉じる button が無いと、キーボードで閉じる手段が Escape だけになる (`docs/guides/accessibility.md`「ダイアログの閉じる手段を残す」)

## a11y 最低基準

lint は custom `<Button>` の中身を見ない。テストが画面を見るのは `expectNoA11yViolations` を書いたケースだけなので、他は devtools の A11y パネルで触りながら確かめる (`docs/guides/accessibility.md`「層ごとの役割」)。

### accessible name の与え方

名前が要るかと与え方は WCAG 2.2 SC 4.1.2 と APG の Accessible Name Guidance by Role に従う。迷ったら与える側に倒す。与えない判断をしたら理由を実装近傍に残す (`docs/guides/accessibility.md`「accessible name を与える」)。

| 対象                      | 対応                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| テーブルの列見出し (`th`) | `scope="col"`。暗黙の role は locator と一部の支援技術で columnheader に解決されない (ADR-0018)                  |
| ローディング等の状態表示  | `announce()` (`src/lib/live-announcer.ts`) で通知する。項目に `<output>` / `role="status"` を足さない (ADR-0026) |

- live region は初期マークアップに置いて消さない。条件付きで mount した region は読まれないか挙動が揺れる (ADR-0026)
- pending の検証は項目の状態 (行の静的テキスト、ボタンの `aria-disabled`) と announcer の通知で行う。`getByRole("status")` で項目を掴まない (`docs/guides/testing/waiting-and-assertions.md`「状態と通知を検証する」)
- 取得結果の通知は、ページの effect が loader の props の条件の変化で `announce()` し、直前と同じ条件なら出さない。条件を入力欄の値から読むと、前の props の件数を読む (ADR-0027)
- メニュー全体を包む単一の `DropdownMenuGroup` に、トリガーの名前を繰り返す `DropdownMenuLabel` を置かない。menu はトリガーを名前に持つので区別が増えない (`docs/guides/accessibility.md`「メニューの項目をグループに分ける」)
- メニューのグループの見出し (`DropdownMenuLabel`) はグループごとに要否を決め、全グループには求めない。「迷ったら与える側に倒す」はグループの見出しには及ばない。見出しの無いグループも区切りで分かれる (`docs/guides/accessibility.md`「メニューの項目をグループに分ける」)
- ナビゲーションは `<nav>` で包み、複数あるならそれぞれに区別できる名前を与える。同じリンクの組なら同じ名前にする (`docs/guides/accessibility.md`「ナビゲーションを組む」)
- 1 つのまとまり (`<nav>` など) の中では、現在地の項目 1 つだけに `aria-current="page"` を付ける。現在地の印は Void の `Link` (と `ButtonLink`) が付ける。query だけが違うリンクを並べて `aria-current` が 2 つ以上に付くときは、外すリンクにだけ、今の URL に応じて `aria-current` と `data-void-active` の両方を `undefined` で渡す。渡し方と `false` を使わない理由は `docs/guides/accessibility.md`「ナビゲーションを組む」

### accessible name の落とし穴

- Base UI の Select / Combobox の trigger は `FieldLabel` / `SelectLabel` / `ComboboxLabel` を指さないことがある。見える label で名付けるなら label に id を付けて trigger の `aria-labelledby` で指す (`docs/guides/accessibility.md`「accessible name を与える」)
- Base UI の Checkbox / Radio は、根が `span` の既定では `<label htmlFor>` や包む `<label>` からの名前をクライアントでしか付けないことがある。サーバーの HTML から名前を持たせるなら `aria-labelledby` で指す (`docs/guides/accessibility.md`「accessible name を与える」)
- 入力欄を popup の中に置いた Combobox の trigger は combobox になる。既定の「候補を開く」のままにせず、欄の名前を渡す。popup の中の `ComboboxInput` は `showTrigger={false}` にする (`docs/guides/accessibility.md`「accessible name を与える」)
- Base UI の Select / Combobox の listbox (Combobox の `grid` では grid) は名前を持たないことがあるので、`SelectContent` と `ComboboxList` に欄の名前を `aria-label` か `aria-labelledby` で渡す (属性は型で必須だが空文字は止めない。axe-core は popup の listbox も grid の名前も検査しないことがある) (`docs/guides/accessibility.md`「accessible name を与える」)
- `Spinner` は `aria-hidden` で使う。`status` に中身と同じ文言の名前を付けない (`docs/guides/accessibility.md`「accessible name を与える」)
- 名前の文字を inline でない子要素 (flex や grid の item、block、inline-block) に分けない。Chrome が境界に空白を入れて名前が分断される。略記と全文を出し分けるなら可視側を `aria-hidden`、全文を 1 つの `sr-only` に置く (`docs/guides/accessibility.md`「accessible name を与える」)
- 名前に関わる要素を切り出す前後で `getByRole({ name })` の結果が変わらないことを確かめる (`docs/guides/accessibility.md`「accessible name を与える」)
