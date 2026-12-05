# ADR-0025: placeholder には例示だけを置き、色を専用トークンへ切る

- Status: Accepted
- Date: 2026-12-03
- 関連: ADR-0024 (トークンの値の決め方、`--muted-foreground` を下げた判断、実描画と axe による検算。検算は `::placeholder` には届かない) / ADR-0020 (乖離の記録先)

## Context

ADR-0024「値は palette の段に乗せる」に従って `--muted-foreground` の light を `mist-600` へ下げた。`--muted` の上で WCAG 2.2 SC 1.4.3 の 4.5:1 を満たすためである。
このトークンは `::placeholder` も塗っており、下げると例示テキストが入力済みの値と紛れる方向へ動く。

placeholder には向きの逆な要求が 2 つ掛かる。

| 要求               | 出所                                            | 色を動かす向き |
| ------------------ | ----------------------------------------------- | -------------- |
| 背景と 4.5:1       | SC 1.4.3                                        | 濃くする       |
| 入力値と区別が付く | 入力済みと誤認してフィールドを飛ばす経路 (NN/g) | 薄くする       |

後者に 3:1 を当てる。SC 1.4.1 は色が唯一の手段でないことを求め、明度差を追加の手がかりとして数える基準を 3:1 に置いている。
**この 3:1 は当てはめであって、placeholder と入力値の関係に SC 1.4.1 を適用すると書いた出典は無い。**

**1.4.3 が placeholder に掛かること自体は争われていない。** Understanding SC 1.4.3 の Intent が "including placeholder text" と名指しで含めている (勧告本体ではなく Understanding 側の記述)。

w3c/wcag#4343 が問うているのは「情報を足さない placeholder」を免除できるかで、2026-09-21 時点で open である。**免除の軸は例示かどうかではなく、ラベルが名指していない情報を足すかどうかである。** detlevhfischer は `<input placeholder="Mary">` を「コントラスト要件は掛からない」側に置く一方、同じ例示でも `placeholder="Mary Smith"` は姓名の構成を伝えるので「もはや適合しないと言える」とする。`placeholder="DD.MM.YYYY"` のように書式を伝える形が要件を満たす必要がある点には、異論が出ていない。

**免除の筋そのものへの反対もある。** mbgower は「冗長かどうかは関係がなく、SC 1.4.3 の incidental の例外は placeholder に及ばない」と述べている。philljenkins の「ラベルを 4.5:1 に保ったうえで placeholder は 3:1 + イタリック」案も含め、決着していない。

**この色を検査は測っていない。** 2026-10-10 に読んだ `axe-core@4.14.0` の `color-contrast` は、空の入力欄にもマッチし (`lib/rules/color-contrast-matches.js` の `// Match all form fields, regardless of if they have text`)、`::placeholder` ではなく要素自身の `color` で比を出していた。基準に届けば合格、届かなければ incomplete (`emptyValue`) にしていた。この扱いを入れた dequelabs/axe-core#5359 は「Placeholder contrast using `::placeholder` color is not implemented here」と書く (2026-10-10 に確認)。**緑であることは placeholder が測られたことを意味しない。**

## Decision

**placeholder には例示だけを置き、その色を `--placeholder` として `--muted-foreground` から切る。**

可視ラベルの代わりに placeholder を使わない。書式・構成・必須条件の説明も置かない。それらは可視ラベルと `FieldDescription` (`src/components/ui/field.tsx`) が持ち、`--foreground` / `--muted-foreground` で 4.5:1 を満たす。

**「何を置くか」と「その色が適合するか」は別の問いで、軸も違う。** 置くものは Carbon (carbon-design-system/carbon#7515) の分類に従い、例示か指示かで分ける。色が免除されるかは w3c/wcag#4343 の軸で、ラベルが名指していない情報を足すかで分かれる。2 つは一致しない。例示でも書式を伝えるもの (`placeholder="Mary Smith"`) は置いてよいが、入力を始めると消えるので、送る前に確かめる必要がある書式は `FieldDescription` にも書く (WAI Forms Tutorial「Form Instructions」の Placeholder text)。

トークンを切る形そのものは ADR-0024「1 つのトークンが用途を兼ねて両立しないときは、狭い側を別トークンへ切る」が持つ。

### 対象外 — `select` の空状態

`select` の `data-placeholder:` は `--muted-foreground` のまま残す (`src/components/ui/select.tsx`)。
擬似要素ではなく実テキストの span を着色するので axe が通常テキストとして評価し、SC 1.4.3 が掛かる。内容も「状態を選択」のような指示で情報を持つ。

### 段の選択

placeholder には、入力欄が置かれる面の上で背景と 4.5:1、入力値 (`--foreground`) と 3:1 の両方を課す。課す面はモードで違う。

| モード | 課す面                                                                                                 | 理由                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| light  | `--background`・`--popover`・`--card`・`--sidebar` と、combobox の popup (`--popover` に `--input/30`) | `input.tsx` と `textarea.tsx` は light で背景を透かす。`dark:` を付けずに `--input/30` を重ねるのは、combobox の popup の入力欄だけである |
| dark   | `--background`・`--popover`・`--card`・`--sidebar` と、それに `--input/30` を重ねた面                  | `input.tsx`・`textarea.tsx`・`input-group.tsx` が `dark:bg-input/30` を付ける                                                             |

面ごとに測ることは、規格の定義から導かれる。「面を列挙せよ」と書いた条文は無い (2026-09-21 に勧告本体 / Understanding / Techniques / ACT を検索して不在を確認)。導出元は勧告本体の glossary が `contrast ratio` に付ける note で、Understanding の Key Terms はそれを引き写している。Note 3 / 4 が背景を「そのテキストが通常の利用で実際に載る背景」と定義し、Note 6 が評価対象を "color pairs ... an author would expect to appear adjacent in typical presentation" と複数形で書く。テーマやダイアログの面は typical presentation の側に入るので、Note 6 が続けて免除する "unusual presentations" (UA による色の変更はその例示) には当たらない。
W3C 自身の推奨値も面に依存する。WAI Forms Tutorial の `::placeholder { color: #767676 }` は "assuming the background of the element is white" と断りがあり、`#ffffff` 上 4.54 に対し `#f4f4f4` 上では 4.13 で割る。

base color (mist) の段は、どのモードでも両方を満たさない。表は、課した面のうちいちばん低い面と、入力値との比である。2026-12-05 に、段の値を一時的に `--placeholder` へ置いて `vp run contrast` で測った (`docs/guides/styling-and-tokens.md`「比を測る」)。

|                                                                              | `mist-400` | `mist-500` | `mist-600` |
| ---------------------------------------------------------------------------- | ---------- | ---------- | ---------- |
| light の、いちばん低い面 (combobox の popup)                                 | 2.29       | 4.32       | 6.92       |
| light の、入力値                                                             | 8.07       | 4.27       | 2.67       |
| dark の、いちばん低い面 (`--popover`・`--card`・`--sidebar` に `--input/30`) | 6.33       | 3.35       | 2.09       |
| dark の、入力値                                                              | 2.35       | 4.43       | 7.10       |

**段の間の、帯の中ほどの値を light と dark で別に置く。** ADR-0024「値は palette の段に乗せる」の例外で、段の規則が避ける「閾値を跨ぐ最小の値」にしないため、帯の両端のどちらからも離す。帯は、課した面のすべてで両方を満たす placeholder の L の範囲で表す。

| モード | 値                                                       | 帯 (L)       | いちばん低い面の比                                        | 入力値との比 |
| ------ | -------------------------------------------------------- | ------------ | --------------------------------------------------------- | ------------ |
| light  | `oklch(52% 0.02 213.4)` (`mist-600` と `mist-500` の間)  | 47.7%〜55.1% | 5.13 (combobox の popup)                                  | 3.60         |
| dark   | `oklch(64.5% 0.017 214)` (`mist-500` と `mist-400` の間) | 63.4%〜65.8% | 4.74 (`--popover`・`--card`・`--sidebar` に `--input/30`) | 3.13         |

帯は、2026-12-03 に、`mist` の段の間を L・C・H の線形の補間で掃引し、`scripts/contrast/lib/contrast.ts` の `measurePair` で測った (tailwindcss 4.3.5)。比の列は、2026-12-05 に `vp run contrast` で測った。light の帯は、L の下端を入力値との 3:1、上端を combobox の popup の 4.5:1 が決める。dark の帯は、L の下端を `--popover`・`--card`・`--sidebar` に `--input/30` を重ねた面の 4.5:1、上端を入力値との 3:1 が決める。

Carbon が `$text-placeholder` を 2.55 (light の `--background` 相当) のまま置き、carbon-design-system/carbon#19553 で「placeholder はコントラスト要件の対象ではない」と述べて閉じているのは承知しているが、**これは Understanding 1.4.3 の Intent と正面から食い違うので根拠に使わない。** 参照するのは 3 分類の枠組みだけである。

### 検討した選択肢

| 案                                              | 入力値との 3:1                                                                                                                                                                                                     | 背景との 4.5:1                                                            | 採否                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **例示専用に `--placeholder` を切る**           | light dark とも                                                                                                                                                                                                    | light dark とも (段の間の値)                                              | 採用                                                                                    |
| 段に乗せたまま (light dark とも `mist-500`)     | light dark とも                                                                                                                                                                                                    | どちらも割る (「段の選択」の段の表)                                       | 却下                                                                                    |
| ほかの色系の段を使う (light の `gray-500` など) | light は灰色系の 4 段 (`gray-500`・`zinc-500`・`taupe-500`・`mauve-500`) が両方の列を満たす。dark で両方の列を満たすのは有彩色の段 (`amber-600` など) だけ (2026-12-03、tailwindcss 4.3.5 の palette 全体を測った) | 左の列に同じ                                                              | 却下。base color の mist と色相が揃わず、dark では placeholder に色を持たせることになる |
| `--muted-foreground` と兼ねたまま               | light dark とも失う (「段の選択」の段の表の `mist-400` と `mist-600`)                                                                                                                                              | light dark とも                                                           | 却下                                                                                    |
| dark だけ `mist-400` へ寄せて 4.5:1 を満たす    | dark で失う                                                                                                                                                                                                        | dark は満たす。light は `mist-500` のままで、combobox の popup の中で割る | 却下                                                                                    |
| placeholder をやめ `FieldDescription` へ寄せる  | —                                                                                                                                                                                                                  | —                                                                         | 却下                                                                                    |
| 色に加えイタリックで区別する                    | 色以外の手がかり                                                                                                                                                                                                   | 濃くできる                                                                | 却下                                                                                    |

- `--muted-foreground` と兼ねる案は、`--muted` の上の 4.5:1 と例示の区別を 1 つのトークンに同居させられない。light で `--muted` の上の 4.5:1 を満たす `mist-600` は、入力値との 3:1 を割る (「段の選択」の段の表)
- dark を `mist-400` にすると placeholder が入力値とほぼ同じ明るさになり、入力済みと誤認する経路が開く。低コントラストより重い
- `FieldDescription` へ寄せる案は GOV.UK の立場と一致する。採らないのは、テンプレートとして配る既定から例示の手段を落とす判断を利用者側に残すためで、この ADR は placeholder を使う場合の色を決める
- イタリックは w3c/wcag#4343 で提案され、手がかりを 2 つ持つ根拠とテストの手間を理由に反論されて決着していない

## Consequences

- **この色を見る検査は無い。`vp test run` が緑でも `--placeholder` の値について何も言っていない。** 動かすときの見比べ方は `docs/guides/styling-and-tokens.md`「比を測る」にある
- 値は light と dark で別に置き、どちらも帯の中ほどにある。`--background`・`--foreground`・`--popover`・`--card`・`--sidebar`・`--input` のどれかを動かしたら、帯を測り直す
- dark の帯は狭く、入力値との 3:1 の余裕も小さい (「段の選択」の値と帯の表)
- 値を選ぶときに課した面は、「段の選択」の課す面の表のとおりである。dark では、ほかの面で割るものがある (2026-12-03)。`--muted`・`--secondary`・`--accent` に `--input/30` を重ねた面は 3.94〜3.97 で、mist の段の間のどの値でも入力値との 3:1 と両立しない。`--card` に `--muted/50` と `--input/30` を重ねた面 (表の行の hover など) は 4.34 で、両立する値はあるが帯は別になる。入力欄をこれらの面に置くと割る
- 消費者は `src/components/ui/input.tsx` と `src/components/ui/textarea.tsx` の `example-placeholder`。registry からの乖離として ADR-0020 の許容リストが行を持つ
- `--placeholder` は `@theme inline` へ通していない。当て方は `docs/guides/styling-and-tokens.md`「placeholder の色を当てる」にある
- **消費側からの上書きが決定的でない。** `cn` が `@utility` で作った class を知らなかったためで (2026-09-21、`cn` 0.2.6)、詳細は `docs/guides/styling-and-tokens.md`「placeholder の色を当てる」にある。registry の `placeholder:text-muted-foreground` なら、同じ版の `cn` は確実に落としていた。2026-09-21 時点で上書きしている消費側は無い。`grep -rn 'placeholder:text-' src/ --include='*.tsx'` が返すのは `select.tsx` の `data-placeholder:text-muted-foreground` 1 件だけで、これは `Input` / `Textarea` の口ではない
- placeholder を足すときは 2 つを確かめる。(1) 例示か (ラベルの代わりでも、書式や条件の説明でもないか)。(2) ラベルが名指していない情報を足していないか。確かめ方は `docs/guides/forms-and-inputs.md`「placeholder を足す」にある
- 2026-09-21 時点で、ラベルが名指していない情報を足しているのは `input-group.stories.tsx` の `placeholder="name@example.com"` (差出人ラベルが形式を名指していない) と `placeholder="0"` (数値のみという構成を伝える) の 2 件。どちらも story のカタログである。残る 11 種はラベルの言い換えか値の例示で、情報を足さない
- 再評価の条件は、w3c/wcag#4343 が閉じるか、axe が `::placeholder` を読むようになったとき

## 出典

- Carbon の分け方 (例示は低コントラスト可 / 書式と指示は 4.5:1): https://github.com/carbon-design-system/carbon/issues/7515
- その元になった 3 分類 (option text / 例示 / 書式と指示) を出したレビュー: https://github.com/carbon-design-system/carbon/pull/4799#pullrequestreview-333428266
- 入力済みと誤認してフィールドを飛ばす: https://www.nngroup.com/articles/form-design-placeholders/
- 例示にも placeholder を使わないとする立場 (1.4.3 を理由に挙げる): https://design-system.service.gov.uk/components/text-input/
- placeholder ごと deprecate した例 (比を上げると入力済みに見えるため): https://github.com/adobe/react-spectrum/issues/2935
- 面ごとに対を列挙して CI で落とす例: https://github.com/primer/primitives/blob/f48bc063f7bc0fb3e447386a8c259650ce46dea8/scripts/colorContrast.config.ts
- 冗長な placeholder に 1.4.3 が掛かるかの議論 (2026-09-21 時点で open): https://github.com/w3c/wcag/issues/4343
- WCAG 2.2 1.4.1 Use of Color: https://www.w3.org/TR/WCAG22/#use-of-color
- WCAG 2.2 1.4.3 Contrast (Minimum): https://www.w3.org/TR/WCAG22/#contrast-minimum
- Understanding SC 1.4.3 (Intent が placeholder を名指しで含める。丸めるなの note もここ): https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- WCAG 2.2 勧告本体 `contrast ratio` の Note 3 / 4 / 6 (測る背景の定義と color pairs): https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
- 値が空の入力欄を要素の `color` で測り、基準に届かなければ incomplete にする変更 (`::placeholder` の色は評価しない): https://github.com/dequelabs/axe-core/pull/5359
- WAI Forms Tutorial「Form Instructions」の Placeholder text (入力を始めると消え、送る前に確かめにくくなる。2026-12-03 に読んだ): https://www.w3.org/WAI/tutorials/forms/instructions/
