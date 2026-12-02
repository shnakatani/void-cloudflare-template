# フォームと入力部品

入力スキーマ、フォームの部品、Select と数値と複数行の入力欄、高さのあるダイアログ、一覧の上のフォームのダイアログ、placeholder を書くときの手順と落とし穴を持つ。

| 決定                                                                                                                                                 | ADR      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| ドメイン型は valibot スキーマから導出する                                                                                                            | ADR-0013 |
| 数値入力に `type="number"` を使わず Base UI の NumberField に寄せる                                                                                  | ADR-0021 |
| placeholder には例示だけを置き、色を専用トークンへ切る                                                                                               | ADR-0025 |
| フロントで使うスキーマはテーブル定義から作らず、テーブル定義の型と型テストで突き合わせる                                                             | ADR-0034 |
| ページは URL の変化で作り直さず、取得結果の入れ替わりはページの effect が loader の props の入れ替わりで通知し、直前に通知した条件と同じなら出さない | ADR-0027 |
| 一覧の上に重ねるダイアログは、一覧のページの query で開き、保存と削除は一覧の URL へ redirect して条件を保つ                                         | ADR-0056 |

## how-to

### スキーマを書く

- client に送らせないフィールドがあるときは、保存済みスキーマから `v.omit` で入力スキーマを派生させる (ADR-0013)。派生元が `v.object` なら、未知のキーは reject されず黙って strip される。これは `v.omit` ではなく `v.object` の性質で、`v.strictObject` から派生させると同じ入力が reject される ([valibot docs「object」][] と [valibot docs「strictObject」][] の Explanation)。どちらの挙動を意図したかをテストで固定する
- 入力用と保存用で pipe が分かれる項目 (入力側だけが `v.trim()` を持つ項目など) の呼称は、`TInput` を型引数で与えた 1 つの `v.metadata` action を両方の pipe に渡す。型引数も注釈も無い action は `TInput` が `unknown` に推論され、`v.pipe` に入らない
- `@valibot/to-json-schema` を使うときは、`title` / `description` の action も同じ pipe に足せる。呼称の出処はスキーマ 1 つのまま保てる
- フォームの `onSubmit` では、値を `v.parse(<入力スキーマ>, value)` に通してから送る。TanStack Form は validator に渡したスキーマの変換 (`v.trim()` など) を値に反映しない。[TanStack Form docs「Submission Handling」][] の "Transforming data with Standard Schemas" は "The value passed to the `onSubmit` function will always be the input data." と書き、`onSubmit` の中でスキーマに通すよう案内する。変換を手で書き写すと、スキーマに変換を足したときに送信値だけが古くなる
- 通すのは `v.parse` にする。`onSubmit` は各項目の検証が通ったあとにしか呼ばれないので、ここで失敗するのは項目の validator と入力スキーマがずれたときだけで、throw して気付ける形が合う。`v.is` / `v.assert` は変換を適用しない ([valibot docs「Parse data」][] の "transformations have no effect")。`formApi.parseValuesWithSchema()` は issue だけを返し、変換後の値を返さない ([TanStack Form docs「FormApi」][])

### スキーマの型テストを書く

- 導出型と導出元が一致することの型テストは書かない。常に真になり、何も検出しない
- 別々に書いた 2 つの定義を突き合わせる型テストは書く。テーブル定義と valibot のスキーマは出処が別なので、テーブルごとに、`expectTypeOf<typeof <テーブル>.$inferSelect>().toEqualTypeOf<<読み出しのスキーマの型>>()` で読み出しの型を突き合わせる。書き込みの型は、insert に入力スキーマの型の値を渡す箇所の型検査が止めるので、型テストに書かない。型テストは `src/features/<domain>/<domain>.test-d.ts` に置き、`db/` には置かない。判断は ADR-0034
- `InferOutput` を選んだ判断を守るテストは、導出型の項目を直接参照して書く。スキーマ由来の型どうしを比べる形は、導出元の書き換えを検出せず、default を外す正当な変更で偽のアラームを出す

```ts
const itemSchema = v.object({ done: v.optional(v.boolean(), false) });
type Item = v.InferOutput<typeof itemSchema>;

// InferInput へ書き換えると boolean | undefined になり、ここで落ちる
expectTypeOf<Item["done"]>().toEqualTypeOf<boolean>();
```

### 数値の入力欄を組む

`NumberField` を使う (ADR-0021)。`Field` / `FieldLabel` / `FieldError` の構成と見た目は他の入力欄と同じにし、`NumberField.Input` に `render={<Input />}` を渡して registry の `Input` の意匠をそのまま使う。
テストの取り方は `docs/guides/testing/user-interactions.md`「入力部品を操作する」にある。

### 複数行の入力欄を組む

- 段落に区切って書く長さの文字列 (本文、説明) は改行を許し、`FormTextareaField` (`src/components/parts/form-fields.tsx`) で受ける。改行が無いと長い文が 1 つの塊になり、読み返しにくい。`type="text"` の `input` は値から改行を取り除く ([HTML Standard「Text (type=text) state and Search state」][] の "Strip newlines from the value."。2026-10-15 に確認) ので、改行を許す項目に使えない。値を表示するときは `whitespace-pre-wrap` で改行を保つ。`whitespace-normal` は改行を空白にまとめる
- 欄に高さの上限 (`max-h-*`) を足さない。registry の `Textarea` は `field-sizing-content` で中身の高さまで伸び、ダイアログの中では `DialogScrollBody` が本文のスクロールを持つ。上限を付けると、欄の中とダイアログの本文のスクロールが入れ子になる

### `fieldComponents` の部品を書く

`createFormHook` の `fieldComponents` に登録する部品は、部品の中では使わない `fieldValue` prop を持ち、消費側が `fieldValue={field.state.value}` を渡す。理由は「`fieldValue` で値型を突き合わせる理由」にある。部品ごとに次を守る。実例は `src/components/parts/form-fields.tsx`。

- 部品は `FieldValueTypeCheckProps<T>` を extends する。守らないと、値型の違うフィールドへ差しても型検査が通り、実行時に値の型が崩れる
- 消費側は部品を使うたびに `fieldValue={field.state.value}` を書く。必須 prop なので、書き忘れは型検査が止める
- prop の名前は `value` にしない。部品が内部で `Input` へ渡す `value` と紛れる
- `expectTypeOf` で `ComponentProps<typeof 部品>["fieldValue"]` を固定する型テストを、部品の隣の `*.test-d.ts` に書く。prop が外れても誰も気付かないためである。検査のされ方は `docs/guides/testing/type-tests.md`「型テストを置く」にある
- 検証エラーは `form-fields.tsx` の `useFormFieldState` が返す `errors` を `FieldError` に渡し、`field.state.meta.errors` をそのまま渡さない。validator は Standard Schema の issue のほかに文字列や任意の値を返せ ([TanStack Form docs「Custom Errors」][])、部品は `useFieldContext` 越しに読むので errors は `any[]` になる。`FieldError` は `{ message }` の形しか描かないので、揃えないと文字列のエラーが黙って消える
- errors はどの field でも 1 段平らにしてから揃える。`disableErrorFlat` の field では `flat(1)` が行われず、issue の配列が 1 要素として入る ([TanStack Form docs「FieldOptions」][] の disableErrorFlat)
- `aria-invalid` と `data-invalid` は `field.state.meta.isValid` から取る。TanStack Form が submit を止める判定と同じ値である。`errors.flat(1)` の件数で決めると、`disableErrorFlat` の field で validator が `[]` を返したとき (errors は `[[]]`) に invalid が落ち、submit が止まる理由が支援技術から読めなくなる

### Select に候補を渡す

- `Select` (Base UI の `Select.Root`) に `items` を渡し、同じ配列から `SelectItem` を描く。`items` が無いと、`SelectValue` はトリガーに値そのもの (ID などの内部値) を出す ([Base UI docs「Select」][] の Formatting the value)。形は `Record<string, ReactNode>` か `{ value, label }[]` にする
- `items` を渡すのは shadcn の base の形である。[shadcn skill「Base vs Radix」][] の Select は "Base requires an `items` prop on the root." と書き、[shadcn docs「Select」][] の Usage も `items` を渡す。`SelectValue` の children 関数と object values を使わない理由は「Select に `items` を渡す理由」にある
- 実例は `src/components/parts/form-fields.tsx` の `FormSelectField`

### Select の値を解決する

選んでいた値が候補から消えたことを、`onValueChange` の `null` 通知で検出しない。値の解決は消費側で引き取り、次の形にする。理由は「Select の値を消費側で解決する理由」にある。実例と、通知が来る条件の読み取りは `src/components/parts/form-fields.tsx` の `FormSelectField` の docstring にある。

| 受けたもの                | 扱い                                                                                                                                                                                                            | 守らないと                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `onValueChange` の `null` | form の値を消さない。`console.warn` に現在値と突合元を残す                                                                                                                                                      | 候補の入れ替えで form の値が黙って消える                                                 |
| `options` に無い値        | 表示を保ったまま、`console.warn` に値と突合元を残す                                                                                                                                                             | Base UI との配線の不整合が誰にも見えない                                                 |
| 候補から消えた値          | 表示は保つ。`options` が描画中に変わりうるとき (query や別のフィールドから来るとき) は、保存を消費側の validator で止め、選び直しを促す (`form-fields.stories.tsx` の `SelectBlocksSubmitWhenValueLeftOptions`) | 通知が来ない条件 (未登録、`null`、マウント時の値へ戻る) で、候補に無い値のまま送信される |

- `FormSelectField` を包まずに `Select` を使う箇所は、同じ引き取りを自分で書く
- `options` が描画中に変わりうるとき (query や別のフィールドから来るとき)、validator は `form.AppField` の `validators` に宣言する。部品の中から足す公式の形は見つからない (2026-09-26 に [TanStack Form docs「Form and Field Validation」][] と [TanStack Form docs「Form Composition」][] を確認)。validator は送信時にも走るので、候補の変化で再検証されなくても送信で止まる ([TanStack Form docs「Form and Field Validation」][] の Preventing invalid forms from being submitted)
- 候補が別のフィールドから決まるなら、依存元の `listeners` で値を空に戻す形もある ([TanStack Form docs「Side effects for event triggers」][])。候補が query など form の外から来るときは validator で止める

### 高さのあるダイアログを組む

入力項目が多く、恒常的に viewport の高さを超えるダイアログは、本文を `DialogScrollBody` (`src/components/ui/dialog.tsx`) で包み、本文だけを内部スクロールさせる。見出し・X ボタン・フッターが常に見える。フォームを持つダイアログは、器を `ActionDialogContent` (`src/components/action/dialog.tsx`) にする。見え方は `src/components/action/dialog.stories.tsx` の `Overflowing` で確かめる。

```tsx
<ActionDialogContent submitAction={save}>
  <DialogHeader>…</DialogHeader>
  <DialogScrollBody>
    <FieldGroup>…</FieldGroup>
  </DialogScrollBody>
  <DialogFooter>
    <ActionFormSubmit>保存</ActionFormSubmit>
  </DialogFooter>
</ActionDialogContent>
```

| 組み方                                                                                                      | 守らないと                                                                                                |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 見出し・本文・フッターを器の子として同じ深さに並べる。送信を持たないダイアログの器は `DialogContent` にする | 間に box を挟むと、本文とフッターの間隔と内部スクロールを Popup (`flex-col gap-6 min-h-0`) が持てなくなる |
| フォームを包む `form` を `DialogContent` の外に置かない。`ActionDialogContent` を使う                       | `DialogContent` は Portal で body の下へ出るので、DOM の上で送信ボタンが form の外になり送信が起きない    |
| フッターは `DialogScrollBody` の後ろに置き、本文の中へ入れない                                              | 本文の中のフッターはスクロールで流れる                                                                    |
| 見出しと X ボタンを sticky にしない                                                                         | sticky と内部スクロールの 2 つの固定機構が重なり、どちらが効いているかを実測しないと分からなくなる        |
| 本文の余白は `DialogScrollBody` が持つ (`px-6` / `py-4`)。消費側で padding を足さない                       | スクロール領域の内側に余白が無いと、端の要素の `ring` / `box-shadow` が境界で切れる                       |

- `DialogContent` の padding を変えたら、`DialogScrollBody` の `-mx-6` / `px-6` も変える
- 組み忘れても、registry の Dialog が持つ backstop (`popupOverflowBackstop`) で Popup ごと流れるので、内容は読める。ただし見出しと X ボタンも流れる

### 一覧の上にフォームのダイアログを組む

ADR-0056 に沿って、一覧のページの query で開く追加と編集のダイアログを組む手順。

| 書く場所                                                       | 配線                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 開くリンク                                                     | `ButtonLink` の `href` に、一覧の条件を保ったダイアログの URL (`<一覧>?new=`、`<一覧>?edit=<id>`) を渡し、`preserveScroll` を付ける。閉じたときに探せるよう、`dialogOpenerProps(<開いた元の名前>)` (`src/lib/dialog-final-focus.ts`) を spread する。名前はページの中で開いた元を 1 つに決める文字列 (`<名前>-edit-<id>`)   |
| loader                                                         | 一覧と、開くダイアログの値を返す。開く 1 件が無い・読めないときは値で返す (`docs/guides/data-loading.md`「loader で読めなかったものを返す」)                                                                                                                                                                                |
| ダイアログの Root                                              | `QueryDialog` (`src/components/screens/query-dialog.tsx`) を描き、`dialog` に props の開いているダイアログ (閉じていれば `null`)、`dialogKey` に種類と値の id から作る文字列、`closeHref` に一覧の条件を保った URL、`blocksClose` に保存の Action の pending、`title` にページの title を渡し、中身を `renderDialog` で描く |
| 読み込み中                                                     | `QueryDialog` の `pending` に、`useNavigation()` の行き先が開くダイアログ (`key`・見出し・開いた元の名前) を渡す。行き先は loader と同じく名前ごとに最初の値で読み、URL の文字列では比べない。行き先が一覧でなければ `null`                                                                                                 |
| 見つからない・読めない 1 件                                    | `renderDialog` から `StatusDialogContent` に `status` (`not-found` / `load-failed`)、見出し、開いた元の名前を渡す                                                                                                                                                                                                           |
| キャンセルの `DialogClose`                                     | 保存中は `disabled` を渡す                                                                                                                                                                                                                                                                                                  |
| `ActionDialogContent` (フォームを持たないなら `DialogContent`) | `finalFocus` に `finalFocusToOpener(<開いた元の名前>)` (`src/lib/dialog-final-focus.ts`) を渡す。開いた元を決められない (URL の id を読めない) ときは `null` を渡し、見出しへ移す                                                                                                                                           |
| 保存と削除の action                                            | `usePageAction` / `usePageActionForm` で送り、一覧の条件を保った一覧の URL へ redirect する。ページの query は Void が送信に足す (`docs/guides/react/updates.md`「mutation の書き方」)                                                                                                                                      |
| 操作中 (削除中など) の行の開くリンク                           | `ButtonLink` の `disabled` を渡す (`docs/guides/styling-and-tokens.md`「外見を層の外へ配る」)                                                                                                                                                                                                                               |

- `QueryDialog` が持つのは、閉じる操作を `closeHref` への遷移にすること (scroll を保ち、クロスフェードにしない)、`blocksClose` の間の停止、閉じ終わるまで直前の中身を描くこと、`dialogKey` が替わったら中身を作り直すこと、開閉で `title` を読み上げること、読み込み中を出すこと (ADR-0056)。Root を自分で書くと、これらを 1 つずつ書き写すことになる
- `blocksClose` に渡すのは、そのダイアログ自身の保存の pending だけにする。2026-11-02 時点 (Void 1.4.0) の記録では、止めずに閉じると、閉じる遷移が保存の送信を取り消し、入力も消えた (ADR-0056)
- `dialogKey` に値の id を含めない (種類だけにする) と、開いたまま別の値の URL へ移ったとき、打ち始めた form が前の値のまま残る。ページは URL の変化で作り直されない (ADR-0027)
- 操作中の開くリンクを無効のボタンに描き替えない。操作が失敗して無効が解けると要素が替わり、focus を持っていた利用者の位置が `<body>` へ落ちる
- 開いた元の名前を誤っても、型検査も Base UI も気付かない。ダイアログを足したら、ページのテストで次の 3 つを確かめる
  - 閉じる操作で閉じたら、開いた元のリンクへ focus が戻る (無ければページの見出しへ)
  - 保存したら、開いた元のリンクへ focus が戻る
  - 別のダイアログに替わったとき (別の値の URL へ、追加と編集の行き来、読み込み中から本物へ)、開いた元のリンクが focus を受けない
- 読み込み中を出すまでの待ちは `PENDING_DISPLAY_DELAY_MS` (`src/lib/pending-display.ts`) が持つ。読み込み中を確かめるテストは、`vi.mock(import("@/lib/pending-display"))` (`src/lib/__mocks__/pending-display.ts`) で 0 に縮め、テストごとに待ちの分だけ遅くしない。読み込みの navigation を渡して、読み込み中が開く前の描画 (押したリンクの `Spinner` など) を見るテストは、partial mock で待ちを広げる。広げないと、遅い runner で待ちが過ぎ、読み込み中のダイアログが一覧を `aria-hidden` にして覆う
- `finalFocus` からリンクを返さない。2026-11-02 時点 (`@base-ui/react` 1.9.0) の記録では、Base UI は `finalFocus` を、閉じたのか別のダイアログに替わったのかが分かる前に呼んでいた。返したリンクは替わるときにも focus を受けた。`finalFocusToOpener` は Base UI に `false` を返し、commit の後に開いているダイアログが無いときだけ移す (ADR-0056)
- 替わったときに開いた元のリンクが受ける focus は、すぐに替わる側の入力欄へ移るので、`toHaveFocus` の retry では捉えられない。替わる前に `recordFocusins` (`src/test/assert/focusin.ts`) で記録を始め、替わる側の入力欄の `toHaveFocus` を待ってから、記録に開いた元のリンクが無いことを見る。ダイアログが開いている間は背後の要素が `aria-hidden` になり、`getByRole` は既定で引かないので、記録の要素は可視の文字か `aria-label` で見分ける

### 入力欄の周りに要素を置く

- input の上に疑似要素や別の要素を重ねて、hit 領域を広げない。重なった要素が pointer を受け、本体がクリックを受け取れなくなる。テストでは Playwright の hit-target 検査で click が落ちる (`docs/guides/testing/user-interactions.md`「クリックを発火する」)。registry の `Input` 単体は `src/components/ui/input-pointer.test.tsx` が見る
- checkbox の行を素の `<label>` や手書きの `role="group"` で組まない。複数選択の既定は、`FieldSet` と `FieldLegend` で囲み、その中の `FieldGroup` に `Field orientation="horizontal"` の行 (`Checkbox id` と `FieldLabel htmlFor`) を並べる形にする ([shadcn skill「Forms & Inputs」][] の FieldSet + FieldLegend、[shadcn docs「Field」][] の Checkbox)。ラベルだけの選択肢を並べる通常の複数選択はこの形で組む
- 選択肢ごとに補足 (状態のバッジなど) を添える場面と、選択そのものが画面の主役になる場面では、カード状の選択面を `ChoiceCardList` と `ChoiceCard` (`src/components/parts/choice-card.tsx`) で組む ([shadcn docs「Field」][] の Choice Card)。説明文は `description` に、補足は `trailing` に渡す。どちらも checkbox の説明として読まれる。条件で表示を切り替える補足は、条件で null を返す部品にせず、呼び出し側で条件を書く (`cond && <Badge />`)。行を見分ける識別子は名前として読ませるので、`trailing` でなく `label` に含める。まとまりの名前は、既定の形と同じく外側の `FieldSet` と `FieldLegend` が持つ。`FieldLabel` で `Field` を包む形を部品の外で手書きしない。部品が吸収している点は「複数選択の形を場面で分ける理由」にある
- 複数選択の行の間隔は、`FieldGroup` に `data-slot="checkbox-group"` を渡して詰める。registry の `FieldGroup` がこの属性で間隔を持ち、[shadcn の `dialog-example.tsx`][] もこの形で詰める。skill の例の `className="gap-3"` は、`ui/` の外では `no-restyle` が止める
- 複数選択のまとまりの中の行の `FieldLabel` には `weight="normal"` を渡し、通常の太さで描く。[shadcn の `field-checkbox.tsx`][] が行の `FieldLabel` に付ける `className="font-normal"` に当たる。太さを `className` で変えない。理由は「複数選択の形を場面で分ける理由」にある
- 単独の checkbox は `Field orientation="horizontal"` の中に `Checkbox` と `FieldLabel` を置く。[shadcn の `field-checkbox.tsx`][] の末尾の単独の行と同じく、`FieldLabel` に class も `weight` も渡さない

### placeholder を足す

placeholder を足すときは、次の 2 つを確かめる (ADR-0025)。

1. 例示か。ラベルの代わりでも、書式や条件の説明でもないか
2. ラベルが名指していない情報を足していないか

1 を満たし 2 を満たさないものは置いてよい。2 に当たる例示は入力を始めると消えるので、送る前に確かめる必要がある書式は `FieldDescription` にも書く ([WAI Forms Tutorial「Form Instructions」][] の Placeholder text、ADR-0025)。

## explanation

### ダイアログを内部スクロールにする理由

公式の例は 3 通りある (2026-09-23 時点)。

| 出典                                                             | 形                                                                                                                                                                           |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Base UI docs「Dialog」][] の Inside scroll dialog               | Popup は画面に収めたまま、Header と Actions の間に `ScrollArea` を置いて本体だけをスクロールさせる。Popup の直下に Header / ScrollArea.Root / Actions を並べる               |
| [Base UI docs「Dialog」][] の Outside scroll dialog              | Viewport 側をスクロールさせ、Popup が画面の下端を越えて伸びる                                                                                                                |
| [shadcn docs「Dialog」][] の Scrollable Content と Sticky Footer | Header と Footer の間の本文を `-mx-4 no-scrollbar max-h-[50vh] overflow-y-auto px-4` の div でスクロールさせる。Header / Footer は sticky ではなく、本文の外に置いて固定する |

`ActionDialogContent` は [Base UI docs「Dialog」][] の Inside scroll の並びを保ったまま、`DialogContent` の中を `form` で包む。form は `display: contents` で box を作らないので、見出し・本文・フッターは Popup の直下と同じく flex の子として並ぶ。form の置き場所を出典の形に合わせない理由は「フォームを `DialogContent` の中に置く理由」にある。

- [Base UI docs「Dialog」][] の Outside scroll を採らないのは、見出しと X ボタンが流れるためである。backstop が効いたとき (組み忘れたとき) と同じ見え方を、正規の形にすることになる
- [shadcn docs「Dialog」][] の例のように本文を `max-h-[50vh]` で打ち切らないのは、打ち切りの値が viewport と Dialog の余白に追随せず、ダイアログごとに値を持つことになるためである

### フォームを `DialogContent` の中に置く理由

form の置き場所は 3 通り考えられる。2026-09-25 に確認した。

| 案                                                                                                                                                                                    | 評価                                                                                                                                                                                                             | 採否     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| form を `DialogContent` の外に置き、見出し・本文・フッターを `DialogContent` の直下に並べる ([shadcn の `apps/v4/registry/bases/base/examples/dialog-example.tsx`][] の「With Form」) | `DialogContent` は Portal で body の下へ出るので、DOM の上で送信ボタンが form の外になり、送信が起きない。ブラウザテストで送信ボタンの `form` が `null`、`onSubmit` が 0 回だった (form を中に置いた対照は 1 回) | 却下     |
| Popup を `render` で form として描く                                                                                                                                                  | Popup は描いた要素に `role="dialog"` を付ける。[ARIA in HTML「form」][] が form 要素に許す役割は none / presentation / search で、dialog を含まない                                                              | 却下     |
| `DialogContent` の中を `display: contents` の form で包む (`ActionDialogContent`)                                                                                                     | form が入力欄と送信ボタンの祖先になり、Enter とクリックで送信が起きる。form は box を作らないので、並びは [Base UI docs「Dialog」][] の Inside scroll と同じになる                                               | **採用** |

- [React docs「createPortal」][] は「A portal only changes the physical placement of the DOM node」と書く。[HTML Standard「Association of controls and forms」][] の form owner は「nearest ancestor form element」で、React の木の上の親子関係を見ない
- 上流で同じ症状に触れているのは [shadcn-ui/ui#2918][] のコメントだけである
- `display: contents` の要素は、ブラウザによって accessibility tree から消える ([MDN「display」][]、子孫は残る)。[Adrian Roselli「Display: Contents Is Not a CSS Reset」][] は操作・フォーカスを受ける要素に使わないよう勧め、定期的な確認を求める (2025-07-31 の追記)。この form は操作もフォーカスも受けず、名前を持たないので form の役割として公開されない。確認は `src/components/action/dialog.stories.tsx` の axe が担う

### `fieldValue` で値型を突き合わせる理由

`fieldComponents` に登録した部品は `useFieldContext<T>()` でフィールドを読む ([TanStack Form docs「Form Composition」][] の Pre-bound Field Components)。`T` は部品側の宣言にすぎず、実際にどのフィールドへ差されたかとは結び付かない。number のフィールドに文字列の部品を差しても型検査は通る。[TanStack/form#1240][] が同じ事象を挙げ、pre-bound の field component は型安全でないと報告している (2025-03-07 起票)。
消費側で `name` から型付けされるのは `field.state.value` だけで、部品へ値の型を知らせる経路はこの値を props で受けるしかない。

| 案                                              | 評価                                                                                                               | 採否     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------- |
| 使わない `fieldValue` prop で値型を突き合わせる | 消費側の 1 prop で、`name` 由来の型と部品の型が衝突すれば型エラーになる。[TanStack/form#1240][] の採用回答と同じ形 | **採用** |
| `useFieldContext<T>()` の宣言に任せる           | 宣言が実フィールドと結び付かない ([TanStack/form#1240][])                                                          | 却下     |
| 上流の値型を突き合わせる API を待つ             | stable (1.33.5) の公開型に無い (2026-09-23、`npm pack` で取得して確認)                                             | 見送り   |

### 複数選択の形を場面で分ける理由

[shadcn docs「Field」][] は、選択肢を並べる形として Checkbox の節と Choice Card の節を示す。Choice Card の節の本文 ([shadcn の `field.mdx`][]) は "Wrap `Field` components inside `FieldLabel` to create selectable field groups. This works with `RadioItem`, `Checkbox` and `Switch` components." と書き、デモ ([shadcn の `field-choice-card.tsx`][]) は `RadioGroup` で組む。このテンプレートは複数選択の既定を Checkbox の並びにし、Choice Card は `Checkbox` で組んで場面を限って使う。

| 形                                                                                                                     | 使う場面                                                         | 評価                                                                                                                                                                                                                                                                                                                                                       | 扱い             |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Checkbox の並び (`FieldSet` > `FieldLegend` > `FieldGroup` > `Field orientation="horizontal"`。Field docs の Checkbox) | ラベルだけの選択肢を並べる通常の複数選択                         | [shadcn skill「Forms & Inputs」][] が、関連する checkbox のまとまりに使う形として挙げる。horizontal の `Field` は `FieldLabel` を行の残りの幅へ広げる (`src/components/ui/field.tsx`) ので、行の右端を押しても切り替わる。幅 400px の行で label が x=28〜400 を占め、x=390 を押すと `aria-checked="true"` になった (2026-10-02、shadcn 4.21.0 の registry) | **既定**         |
| Choice Card (`FieldLabel` で `Field` を包む。Field docs の Choice Card。部品は `ChoiceCardList` / `ChoiceCard`)        | 選択肢ごとに補足を添える場面、選択そのものが画面の主役になる場面 | 行ごとに枠線と余白と選択時の面を持つカードの意匠になる (`src/components/ui/field.tsx` の `FieldLabel`)。補足を置く余地と選択時の面があり、選択した行が一覧の中で目立つ。一覧の既定にすると、補足の無い通常の選択肢にもカードの枠が付く。押せる範囲は Checkbox の並びと変わらない                                                                           | 場面を限って使う |

`src/components/parts/choice-card.tsx` は Choice Card の形を `Checkbox` で部品にし、手書きすると落としやすい次の 4 点を吸収する。

| 点                | 部品の持ち方                                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id` の採番       | `id` を省くと `useId` で採番する。`useId` は引数の有無に関わらず毎回呼ぶ。デフォルト引数 (`id = useId()`) にすると、消費側が `id` の有無を切り替えたときに hook の数が変わる                                                                                                                                       |
| 行の cursor       | 有効な行に `cursor-pointer`、disabled の行に `cursor-default` を当てる。registry の `FieldLabel` は cursor を持たず、`Label` の disabled の指定 (`group-data-[disabled=true]`) は祖先に素の `.group` を要求するので、Choice Card の形では当たらない                                                                |
| `trailing` の揃え | `trailing` をタイトルと checkbox の間に置く。horizontal の `Field` は `FieldContent` があると `items-start` になる (`src/components/ui/field.tsx`) ので、補足はタイトルの 1 行目に上端が揃う                                                                                                                       |
| 名前と説明        | 説明文を [shadcn の `field-choice-card.tsx`][] と同じく `FieldContent` の中の `FieldTitle` の下に置く。checkbox の `aria-labelledby` を `FieldTitle` に、`aria-describedby` を説明文と `trailing` に向ける。向けないと、label の中の説明文と補足が名前に入る。理由は「Choice Card の名前と説明を分ける理由」にある |

まとまりの中の行の `FieldLabel` は、公式の例に合わせて `weight="normal"` で通常の太さにする。

- [shadcn skill「Forms & Inputs」][] の FieldSet + FieldLegend の例、[shadcn docs「Field」][] の Checkbox の例 ([shadcn の `field-checkbox.tsx`][])、[shadcn の `dialog-example.tsx`][] は、まとまりの中の行の `FieldLabel` に `className="font-normal"` を付ける。`field-checkbox.tsx` の末尾の単独の行と、Choice Card の例 ([shadcn の `field-choice-card.tsx`][]) の `FieldLabel` には付けない
- `ui/` の外では `no-restyle` がこの class を止める。`tooling/lint/config.ts` は `ui/` の外に `allow: ["layout"]` だけを許し、font-weight の class は typography に入る ([shadcn-ui/lint docs「Rules」][] の Categories の表。例は `font-bold`)。2026-10-04 に `@shadcn/lint` 0.2.0 の `vp lint` で出たメッセージは `"font-normal" is not allowed on <FieldLabel>: <FieldLabel> owns its typography. Add a variant in src/components/ui/field.tsx only if the design explicitly calls for this treatment.` だった
- `docs/guides/styling-and-tokens.md`「部品の見た目を変える」の順に照らすと、0 の段には当たらない。registry の `FieldLabel` には太さを切り替えるノブ (data 属性・CSS 変数・prop) が無い
- まとまりの中の行の通常の太さは、複数選択のまとまりのたびに繰り返す見た目で、公式の例も明示的に付けるので、1 の段に当たる。`src/components/ui/field.tsx` の `FieldLabel` の `weight` の variant と、台帳 `docs/registry-deviations.md` の行で持つ
- variant の名前は、変える性質 (`weight`) と、公式の例の class と同じ語 (`normal`) にする。公式の例を写すときに `className="font-normal"` が `weight="normal"` へ 1 対 1 で置き換わる
- `ChoiceCard` には当てない。Choice Card の例は `FieldLabel` に太さを付けず、カードの見出しは `FieldTitle` が自分の太さ (`font-medium`) で描く

### Choice Card の名前と説明を分ける理由

Choice Card は `FieldLabel` (`<label>`) の中にタイトル・説明文・`trailing` を置く。Base UI の `Checkbox` は、自分を包む label を `aria-labelledby` で指して名前にする。

- accname は、`aria-labelledby` が指す要素の子孫のテキストを、深さによらず名前に集める。子孫が `aria-label` などで自分の text alternative を持つときだけ、その値が子孫のテキストに代わる ([accname 1.2][] の 4.3.2 の注記 "results in text collected from all the elements in the current node's subtree, no matter how deep it is. However, any given descendant node's text alternative can result from higher precedent markup described in steps B through D above")。説明文と補足は素のテキストなので、shadcn の例のままでは名前に入る
- `aria-describedby` には、名前に使ったテキストを除く規定が無い。[accname 1.2][] の 4.2 で名前との重複を除く条件が付くのは、優先順の 3 (host language、"only if they were not already used for the accessible name") と 4 (`title`、"Only use if not already used for the accessible name of this node") だけである。説明文を `aria-describedby` に結ぶだけでは、説明文が名前と説明の両方で読まれる
- [APG「Providing Accessible Names and Descriptions」][] は名前を "a short string, typically 1 to 3 words" とし、説明は "A visible description together with aria-describedby is generally recommended." と書く。同じ役割の要素には "Create unique names for elements with the same role unless the elements are actually identical." と求めるので、行を見分ける識別子は名前に入れる
- [Base UI docs「Forms」][] の Naming form controls は、Input controls の例 (Implicitly labeling a switch) で `Field.Label` に control と文言を包み、`Field.Description` をその外に置く。Describing the control は `Field.Description` が説明を自動で結ぶと書くので、名前はラベル、説明は説明文になる

| 案                                                                                      | 名前 / 説明 (Chromium の accessibility tree、2026-10-04)         | 評価                                                                                                                                                                                            | 採否     |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| shadcn の例のまま                                                                       | 「チームA 開発と運用を担当する 管理者」/ なし                    | 名前が長く、説明として区別されない                                                                                                                                                              | 却下     |
| 例に `aria-describedby` だけを足す                                                      | 「チームA 開発と運用を担当する 管理者」/「開発と運用を担当する」 | 説明文を名前と説明で 2 回読む                                                                                                                                                                   | 却下     |
| 説明文を label の外へ出す (Base UI の形)                                                | 「チームA」/「開発と運用を担当する」                             | 枠・選択時の面・フォーカスリングは `FieldLabel` が持つ (`src/components/ui/field.tsx`) ので、説明文がカードの外に出るか、その見た目を `parts/` に写すことになる。説明文を押しても切り替わらない | 却下     |
| `aria-labelledby` を `FieldTitle` に、`aria-describedby` を説明文と `trailing` に向ける | 「チームA」/「開発と運用を担当する 管理者」                      | 見た目と押せる範囲は shadcn の例のまま、名前と説明は Base UI の形と同じ分け方になる。明示した `aria-labelledby` は Base UI が付ける値より優先される                                             | **採用** |

`trailing` は任意の要素なので、id を付けるために素の `span` で包む。`display: contents` にはしない。

- `display: contents` の要素の accessibility tree での扱いは、ブラウザごとに不具合と修正を重ねてきた ([Adrian Roselli「Display: Contents Is Not a CSS Reset」][])
- 他のブラウザで説明に入るかを、テストで確かめられない。Playwright の ARIA snapshot が持つのは役割・名前と `checked` などの状態で、説明を含まない ([Playwright docs「ARIA snapshots」][])。ブラウザの accessibility tree から説明を読めたのは、Chromium の CDP (`Accessibility.getFullAXTree`) だけだった (2026-10-04、Playwright 1.63.0)
- 素の `span` は flex の子になるので、呼び出し側が補足に付けた `self-*` の揃えは包みの中にしか効かない。補足はタイトルの 1 行目に上端を揃える
- 包むかどうかは値で決め、何も描かない値 (undefined・null・真偽値・空文字と、それだけの配列) では包まない (`src/components/parts/renders-nothing.ts`)。部品が何を描くかは React の中から分からない ([React docs「Children」][] の "There is no way to get the rendered output of an inner component like `<MoreRows />` when manipulating children.")。条件で null を返す部品を渡すと、何も描かなくても包みが残り、隙間が 1 つ増える

### Select に `items` を渡す理由

[Base UI docs「Select」][] の Formatting the value は、トリガーに値ではなく表示名を出す手段を 3 つ挙げる。

| 案                              | 評価                                                                                                                                        | 採否     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `Select.Root` に `items` を渡す | 1 つの配列からトリガーの表示とリストの項目を描くので、値と表示名の対応を 1 か所に持つ。[shadcn skill「Base vs Radix」][] が base に求める形 | **採用** |
| `Select.Value` の children 関数 | 値から表示名への対応を、リストの項目とは別にもう 1 か所書く                                                                                 | 却下     |
| 項目の値を object にする        | form の値が object になり、スキーマと送信する値の形が変わる                                                                                 | 却下     |

### Select の値を消費側で解決する理由

Base UI の `Select` は、候補が変わって現在値が候補から消えたとき、自分で値を戻して `onValueChange` を呼ぶことがある。この自己リセットは公式 docs に無い挙動で、通知が来ない条件があり、版で経路が変わる。条件の読み取りと版は `src/components/parts/form-fields.tsx` の `FormSelectField` の docstring にある。

| 案                                             | 評価                                                             | 採否     |
| ---------------------------------------------- | ---------------------------------------------------------------- | -------- |
| 消費側で値を解決し、Base UI の通知は警告に使う | 通知の有無に依らず form の値が決まる                             | **採用** |
| Base UI の自己リセットに任せる                 | 公式 docs に無い挙動で、通知されない条件があり、版で経路が変わる | 却下     |

## 出典

本文の出典の名前がリンクになっている。名前と URL の対応は、この節のソースにあるリンクの定義が持つ。shadcn-ui/lint docs「Rules」は `@shadcn/lint` 0.2.5 に固定した版を指し、2026-11-23 に原文と照らした。valibot docs の「object」と「strictObject」は valibot 1.5.0 に固定した版を指し、2026-11-23 に原文と照らした。

[WAI Forms Tutorial「Form Instructions」]: https://www.w3.org/WAI/tutorials/forms/instructions/
[TanStack Form docs「Submission Handling」]: https://tanstack.com/form/latest/docs/framework/react/guides/submission-handling
[valibot docs「Parse data」]: https://valibot.dev/guides/parse-data/
[TanStack Form docs「FormApi」]: https://tanstack.com/form/latest/docs/reference/classes/FormApi
[TanStack Form docs「Custom Errors」]: https://tanstack.com/form/latest/docs/framework/react/guides/custom-errors
[TanStack Form docs「FieldOptions」]: https://tanstack.com/form/latest/docs/reference/interfaces/FieldOptions
[TanStack Form docs「Form and Field Validation」]: https://tanstack.com/form/latest/docs/framework/react/guides/validation
[TanStack Form docs「Form Composition」]: https://tanstack.com/form/latest/docs/framework/react/guides/form-composition
[TanStack Form docs「Side effects for event triggers」]: https://tanstack.com/form/latest/docs/framework/react/guides/listeners
[Base UI docs「Dialog」]: https://base-ui.com/react/components/dialog
[HTML Standard「Text (type=text) state and Search state」]: https://html.spec.whatwg.org/multipage/input.html#text-(type=text)-state-and-search-state-(type=search)
[shadcn docs「Dialog」]: https://ui.shadcn.com/docs/components/base/dialog
[shadcn の `apps/v4/registry/bases/base/examples/dialog-example.tsx`]: https://github.com/shadcn-ui/ui/blob/df1752dfe092957f84aa467d2270436139e3ecc7/apps/v4/registry/bases/base/examples/dialog-example.tsx
[ARIA in HTML「form」]: https://www.w3.org/TR/html-aria/#el-form
[React docs「createPortal」]: https://react.dev/reference/react-dom/createPortal
[React docs「Children」]: https://react.dev/reference/react/Children
[HTML Standard「Association of controls and forms」]: https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#association-of-controls-and-forms
[shadcn-ui/ui#2918]: https://github.com/shadcn-ui/ui/discussions/2918
[MDN「display」]: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/display
[Adrian Roselli「Display: Contents Is Not a CSS Reset」]: https://adrianroselli.com/2018/05/display-contents-is-not-a-css-reset.html
[shadcn skill「Forms & Inputs」]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/skills/shadcn/rules/forms.md
[shadcn docs「Field」]: https://ui.shadcn.com/docs/components/base/field
[shadcn の `field.mdx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/content/docs/components/base/field.mdx
[shadcn の `field-checkbox.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/examples/base/field-checkbox.tsx
[shadcn の `field-choice-card.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/examples/base/field-choice-card.tsx
[shadcn の `dialog-example.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/registry/bases/base/examples/dialog-example.tsx
[Base UI docs「Select」]: https://base-ui.com/react/components/select
[Base UI docs「Dialog」]: https://base-ui.com/react/components/dialog
[accname 1.2]: https://www.w3.org/TR/2026/WD-accname-1.2-20261002/
[APG「Providing Accessible Names and Descriptions」]: https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/
[Base UI docs「Forms」]: https://base-ui.com/react/handbook/forms
[Playwright docs「ARIA snapshots」]: https://playwright.dev/docs/aria-snapshots
[shadcn skill「Base vs Radix」]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/skills/shadcn/rules/base-vs-radix.md
[shadcn docs「Select」]: https://ui.shadcn.com/docs/components/base/select
[TanStack/form#1240]: https://github.com/TanStack/form/discussions/1240
[shadcn-ui/lint docs「Rules」]: https://github.com/shadcn-ui/lint/blob/%40shadcn/lint%400.2.5/docs/rules.md#categories
[valibot docs「object」]: https://github.com/open-circle/valibot/blob/v1.5.0/website/src/routes/api/%28schemas%29/object/index.mdx
[valibot docs「strictObject」]: https://github.com/open-circle/valibot/blob/v1.5.0/website/src/routes/api/%28schemas%29/strictObject/index.mdx
