# スタイルとトークン

色・トークン・文字の階層・余白を扱うときの手順と、コントラスト比の測り方を持つ。

| 決定                                                                                                                                                   | ADR      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| ドキュメントは rules・設計ガイド・決定・docstring・履歴の層に分け、ADR は構造・品質特性・戻しにくさに効く選択に限り、参照は rules の側から一方向に張る | ADR-0001 |
| `src/components/` を役割で分け、design system の著作と消費の境界をディレクトリで表す                                                                   | ADR-0011 |
| mutation は Action 層の `action` prop から `usePageAction` で呼び、二重発火は state だけで塞ぐ                                                         | ADR-0016 |
| registry との乖離は生成時 baseline との 3-way で判別し、許容リスト (registry コードと `src/styles.css`) の行に限る                                     | ADR-0020 |
| design system の層から外へ class 文字列を配らず、共有する外見は部品・prop・variant で配る                                                              | ADR-0022 |
| 色は `@theme` と `@shadcn/lint` の 2 層で semantic token に閉じ込める                                                                                  | ADR-0023 |
| セマンティックトークンの値は上流生成物を土台とし、乖離は WCAG の実測と palette の段で決める                                                            | ADR-0024 |
| placeholder には例示だけを置き、色を専用トークンへ切る                                                                                                 | ADR-0025 |

## how-to

### 色を当てる

- semantic token を使う。淡いハイライトは `bg-primary/10` のような opacity variant、SVG の `fill` / `stroke` は `currentColor` か token で書く
- 新しい意味のある色は、`src/styles.css` の `:root` / `.dark` に CSS 変数を定義してから使う。定義より前に utility を書くと、`no-unknown-classes` が止める
- 露出の口 (`@theme inline` で utility にするか、`:root` と `@utility` だけにするか) は、誤った当て方を誘う既存の書き方があるかで選ぶ (ADR-0024「1 つのトークンが用途を兼ねて両立しないときは、狭い側を別トークンへ切る」)
- `@theme inline` へ通した面のトークンを文字として書く余地は残る。面のトークンを文字に使うなら、載る下地ごとに比を測る。2026-09-22 時点で `text-destructive-surface` は light の `--background` / `--card` で 4.76、`--muted` / `--accent` / `--secondary` で 4.28〜4.33 になり、後者は SC 1.4.3 を割る
- 破壊操作のボタンは、テキストでもアイコンでも `variant="destructive"` にする。アイコンだけのボタンは `size` を `icon` / `icon-xs` / `icon-sm` / `icon-lg` から選ぶ ([shadcn docs「Button」][] の `variant`、[shadcn の `button-example.tsx`][] の Icon Only)。hover でだけ色を付ける形は、touch 環境で色が出ない
- `-foreground` を「面の上の文字」以外の意味で使わない。上流はこの接尾辞を solid な面の上の文字に割り当てており、別の意味を載せると次の生成で衝突する
- `src/styles.css` の `@theme` (`--color-*: initial`) は import より後ろ、`@theme inline` より前に置く。後ろへ動かすと semantic token まで消える
- `cn` は npm の `cn` パッケージから import する。registry が `@/lib/utils` ではなくそこから取るので、`src/lib/utils.ts` は置かない (ADR-0020)

### `color-mix()` を書く

`no-arbitrary-values` は、`color-mix()` の材料が semantic token だけでも color category と判定する (ADR-0023)。`var(--...)` だけを材料にした `color-mix()` は、行単位で `no-arbitrary-values` を抑制して書き、registry の中なら台帳 `docs/registry-deviations.md` の「行単位の lint 抑制」にも記録する。

抑制は class 文字列の行全体に効く。抑制した行へ後から色の任意値を足すと、診断なしで通る。抑制した行を触るときは、足す class が token だけかを目で確かめる。

### 外見を層の外へ配る

部品ディレクトリ (`ui/`) から外へ class 文字列を配らない (ADR-0022)。外見を共有したいときは、次のどれかにする。

| 配り方                               | 使う場面                       |
| ------------------------------------ | ------------------------------ |
| 部品として配る                       | 外見と構造がひとまとまりのとき |
| prop として受ける                    | 消費側が値を選ぶとき           |
| `ui/` の `cva` の variant として配る | 同じ部品の見た目を分けるとき   |

- `ui/` の内側での共有は対象外で、class 定数の export 自体は禁じない。`ui/` の外のファイルが import して部品へ渡せば規則が落とす
- ボタンの見た目のリンクは `ButtonLink` (`src/components/parts/button-link.tsx`) で組み、`Button` の `render` でリンクを描かない ([shadcn docs「Button」][] の As Link)。ボタンの見た目のリンクを部品 (`TooltipTrigger` など) の `render` に渡すときも `ButtonLink` を渡す。`render` に渡した `ButtonLink` で tooltip が開き、押すと遷移を要求することは `button-link.test.tsx` が見張る。無効にするときは `ButtonLink` の `disabled` を渡し、`aria-disabled` を直に渡さない (型が止める)。`Link` の props に無効の状態は無い ([Void docs「Pages Adapters」][] の React Runtime)。2026-11-02 時点 (`@void/react` 1.4.0) の記録では、`aria-disabled` を付けただけでは押すと遷移した。`disabled` は同じ `a` のまま押下を止めるので、focus を持ったまま無効が解けても focus は動かない。リンクを無効のボタンに描き替えると、解けたときに要素が替わり、focus が `<body>` へ落ちる
- `@void/react` の `Link` を描く部品 (`Link`、`ButtonLink`) を部品の `render` に渡すときは、`prefetch="visible"` を付けない (`SidebarMenuButton` の `render` に `Link` を渡す形も当たる)。`render` が渡す ref が、`Link` が先読みの観測に使う内部の ref に代わり、先読みが起きず、何も報告されない。`render` に渡した `ButtonLink` が visible の先読みをしないことは `button-link.test.tsx` が見張る。2026-11-24 に `@void/react` 1.11.0 と Base UI 1.9.0 で、`TooltipTrigger` の `render` に渡した `ButtonLink` でも hover の先読みが起き、tooltip の popup がリンクに合わせて付くことを確かめた
- 部品として配るとき、その部品をどの層が持つかは、層の役割 (ADR-0011) と、汎用の層が負う責務の範囲 (ADR-0016) で決める
- `ui/` の variant 関数 (`buttonVariants` など) を `ui/` の外で呼ぶときの書き方は、`docs/guides/lint/tailwind-and-shadcn.md`「`ui/` の variant 関数を外で呼ぶ」にある
- 状態による見た目の分岐は、1 か所だけなら `cn()` の中の三項で書く ([shadcn skill「Styling & Customization」][] の Use cn() for conditional classes)。同じ形の分岐が 2 か所以上に重なったら、ui 部品自身の見た目なら、手段を「部品の見た目を変える」の表で選ぶ。`ui/` の外の見た目なら部品として切り出す ([Tailwind CSS docs「Styling with utility classes」][] の Using components)。切り出した部品の中では、自分の prop による見た目の分岐を `cva` で書いてよい (shadcn/ui の部品も同じ形で、[shadcn の `button.tsx`][] は部品のファイルの中で定義した `buttonVariants` を部品が呼ぶ)
- `ui/` の外で定義した `cva` の戻り値は export して他のファイルから呼ばない。見た目を他のファイルと共有するなら部品として切り出す ([Tailwind CSS docs「Styling with utility classes」][] の Using components: "If you need to reuse some styles across multiple files, the best strategy is to create a _component_ if you're using a front-end framework like React, Svelte, or Vue, or a _template partial_ if you're using a templating language like Blade, ERB, Twig, or Nunjucks.")。import した `cva` の戻り値を部品へ渡すと、`require-static-classes` が落とす ([shadcn-ui/lint docs「require-static-classes」][] の Variant functions)

### 部品の見た目を変える

ui 部品の見た目を変えたいときは、上の行から順に当てはめ、最初に当てはまった行の直し方を採る。

| 順  | 当てはまる場面                                                                                  | 直し方                                                                                                                                                                                                                                                                                                                                                                                   | 出典                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | 公式の例が既定のまま使っている場面か、公式のノブ (data 属性・CSS 変数・prop) で同じ見た目になる | 上書きをやめて既定かノブに寄せる                                                                                                                                                                                                                                                                                                                                                         | [shadcn skill「Customization & Theming」][] の Customizing Components の順 (既存の variant → className → 新しい variant → 包み)。className は `no-restyle` が止めるので、このテンプレートでは飛ばす                                                                                                                                                                                                                                                                                                                                                                                         |
| 1   | ui 部品自身の見た目を変える、再利用する見た目で、デザインが明示的に求めるもの                   | `ui/` の `cva` に variant を足し、台帳 `docs/registry-deviations.md` に行を足す                                                                                                                                                                                                                                                                                                          | [shadcn-ui/lint docs「Configuring your design system」][] の冒頭、[shadcn skill「Customization & Theming」][] の「3. Add a new variant」。2026-10-04 に `@shadcn/lint` 0.2.0 で `FieldLabel` に出た `no-restyle` の案内文も、デザインが明示的に求めるときだけ variant を足すよう求めた。台帳に行を足すのは ADR-0020「追加と削除の基準」                                                                                                                                                                                                                                                     |
| 2   | ui 部品自身の見た目は変えず、外側に置く装飾 (1 つの部品だけの枠・背景・余白など)                | ui 部品の外側を素の要素で包み、そこに class を書く。素の要素は `no-restyle` の対象外                                                                                                                                                                                                                                                                                                     | [shadcn docs「Data Table」][] の Cell Formatting、[shadcn-ui/lint docs「no-restyle」][] の Limits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 3   | 画面ごとに値が変わるのが正しい変更                                                              | `no-restyle` の `contracts` で、その部品のその範囲だけを許す。粒度は class グループか個別の class にする。実例は `ScrollArea` に layout に加えて角丸 (class グループ `rounded`) だけを許す contract (`tooling/lint/config.ts`、ADR-0011)                                                                                                                                                 | [shadcn-ui/lint docs「Configuring your design system」][]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 4   | `@utility` で定義した class                                                                     | `no-restyle` は `@utility` の本体が設定するプロパティで class を分類する ([shadcn-ui/lint docs「no-restyle」][] の Limits)。分類されたカテゴリで上の順 0〜3 のどれに当たるかを決め、許してよいカテゴリなら contract の `allow` で通す。分類できず `unclassified` と報告された class は、class の名前で contract の `allow` に書いて通す ([shadcn-ui/lint docs「Rules」][] の Categories) | [shadcn-ui/lint docs「no-restyle」][] の Limits、[shadcn-ui/lint docs「Rules」][] の Categories。2026-11-23 に `@shadcn/lint` 0.2.5 (oxlint 1.94.0) の `vp lint` で、`src/components/screens/` に置いた `<Input className="example-placeholder">` は color に分類されて止まり ("owns its color")、`@apply` で書いた `<ScrollArea className="scroll-area-focus-outline">` は "the grammar cannot tell what it changes" で止まった。2026-09-25 時点では、`@utility` の class の誤った報告 ([shadcn-ui/lint#4][]、[shadcn-ui/lint#18][]) が open で、どちらも 2026-10-10 に completed で閉じた |

- contract は部品の名前で決まり、置き場所では決まらない。許すと検査が走る全ファイルでその部品に同じ自由が生まれるので、値を画面ごとにそろえたい見た目を contract にしない ([shadcn-ui/lint docs「Rules」][] の Contracts)
- contract に `allow` を書くと、トップレベルの `allow` を置き換える。contract 側にも `layout` を書き直す ([shadcn-ui/lint docs「Rules」][] の Contracts)

`ui/` の外では、`ScrollArea` の見た目を次の 3 か所に分けて持たせる。Viewport は Root の角丸を受け継いで中身と focus ring を切り抜くので、角丸だけは Root に当てる (ADR-0011)。

| 見た目       | 置き場所                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| 角丸         | `ScrollArea` の `className`                                                                                |
| 余白         | 中身の要素。lint が余白を止めたときに案内する margin と親の gap は外側の直し方で、内側の余白には使えない   |
| 地の色と枠線 | `ScrollArea` を包む器 (素の要素)。中身にも同じ地を置く (`docs/guides/registry.md`「公式のノブを先に探す」) |

### 文字の階層を選ぶ

文字の大きさと太さは、役割から次の表で選ぶ。

| 役割                         | クラス                    |
| ---------------------------- | ------------------------- |
| ページ見出し                 | `text-lg font-semibold`   |
| セクション見出し             | `text-base font-semibold` |
| 本文・フォームのラベル       | `text-base` / `text-sm`   |
| 補足・タイムスタンプ・バッジ | `text-xs` も使える        |

- ページ見出しは `PageHeader` (`src/components/parts/page-header.tsx`) の `<h1>` で描く。カードの中に置くページ見出しは `CardPageTitle` (`src/components/parts/page-title.tsx`) で描く。どちらも寸法を `ui/card.tsx` の `cardTitleVariants` の `size="page"` から取るので、見出しの class を書き直さない
- 本文に `text-xs` を使わない。タブレットで読みにくくなる
- ページ見出しとセクション見出しを同じ大きさにしない。階層が見た目から読めなくなる

### 間隔の値を選ぶ

ページの間隔は次の表の値にそろえる。表の値はこのアプリで決めた値で、上流から来た値ではない。変えるときは画面で実測し、表を書き換える。

| 対象                 | 値      |
| -------------------- | ------- |
| ページ本体の padding | `p-4`   |
| ページ本体の縦積み   | `gap-4` |
| リストの行間         | `gap-2` |

- ページ本体の `p-4` は、ページ直下のコンテナに掛ける。全画面で中央に寄せるページは対象外
- registry の部品の内部の間隔 (Dialog や Card の padding、`Field` 系の間隔) は registry の既定を基準にし、表に写さない
- 表に無い値を使う前に、意味が違うのか単なる揺れかを問う。同じ意味なら表の値に合わせる
- 別の体系 (1 画面に収める縦の予算など) を持つ画面を足すときは、その画面が表の対象外であることと値の根拠を、実装の近くに書く

### 兄弟の間隔を親の gap に置く

- 間隔の書き方は [shadcn skill「Styling & Customization」][] に従う。`space-x-*` / `space-y-*` を使わず、`flex` と `gap-*` で書く (`No space-x-* / space-y-*` の節: "Use `gap-*` instead.")。このガイドは、その上に値 (「間隔の値を選ぶ」) と、skill を狭める規定 (子の margin で兄弟の間隔を作らない) を足す
- 兄弟の間隔は親の `gap-*` に置き、子の margin (`mb-*` / `mt-*` など) で作らない。[shadcn skill「Styling & Customization」][] は layout に使う `className` の例に `mt-4` を挙げるが、兄弟の間隔には使わない。理由は「兄弟の間隔を親の gap に置く理由」にある
- 例外は registry の部品 (`src/components/ui/`) の中である。`FieldLegend` の `mb-3` のように registry 自身が margin で取る間隔は、消費側で上書きしない
- 例外を足すときは、この節と実装の近くの両方に同じ理由を書く
- 負マージンによる親の padding の打ち消し (`-mx-(--card-spacing)` など) と、`*-auto` による整列 (`ml-auto` など) は兄弟の間隔ではない。この規範の対象外なので、そのまま書いてよく、例外にも挙げない
- 機械では検査しない。レビューで見る

### トークンを作り直す

上流の preset が変わったときや、base color を変えたときは、生成物からやり直す (ADR-0024「土台は空ファイルへの生成物とし、自作分を載せ直す」)。

1. `src/styles.css` を `@import "tailwindcss";` だけに戻す
2. `shadcn init --preset b1Z7Mag76 --base base --force --no-reinstall` で生成する。preset code は `shadcn preset decode` で `vega / mist / blue / chart blue / lucide / geist / radius default / menuAccent subtle / menuColor default` に展開される
3. `init` が一緒に作る `src/lib/utils.ts` を消す
4. 生成物を `docs/registry-baseline/styles.css` に写し、その上に自作分を載せ直す。差分と許容リストの突き合わせは `docs/guides/registry.md`「baseline を取り直して取り込む」
5. 帯を持つトークン (`--placeholder`) を測り直す (「比を測る」)

- 生成に使う preset code は、プロジェクトから `shadcn preset resolve` で復元しない。値が選択肢に無い項目は黙って `neutral` へ落ちる (下の表)。落ちた項目には `*` が付き、脚注 `* Uses preset defaults for values not available as options on shadcn/create.` が出る (`shadcn info --json` では `preset.fallbacks`)。そのコードで生成すると、灰色と chart が `neutral` へ塗り替わる。エラーは出ない

| 項目         | 復元元                                    | 選択肢に無い値のとき |
| ------------ | ----------------------------------------- | -------------------- |
| `baseColor`  | `components.json` の `tailwind.baseColor` | `neutral` へ落ちる   |
| `chartColor` | `--chart-1`〜`--chart-5` の値             | `neutral` へ落ちる   |

- 2026-09-21 に `shadcn@4.21.0` で得た戻り値は、base color が slate だった頃が `bIm515k`、`--chart-*` を palette の外へ動かした場合が `bKX4z2W`、この手順を通した後が `b1Z7Mag76` である。復元が効くのは値が選択肢に収まっている間だけなので、生成に使うコードは文書が持つ
- base color だけを変えるときは `shadcn migrate base-color --from <旧> --to <新>` を使う。値が一致するトークンだけを置換し、一致しないものを名前で報告するので、報告された一覧が意図的な乖離と一致するかを確かめられる

### 比を測る

比は `vp run contrast` で測る。測り方を置き、数値を書き写さない理由は「比の測り方を置いた理由」にある。

```bash
vp run contrast --theme dark --bg '--popover' --bg '--input/30' --fg '--placeholder'
```

- `--bg` は下から順に重ねる。`--fg` と `--bg` は `--input/30` の形で不透明度を付ける。出力は解決後の色、比、SC 1.4.3 と SC 1.4.11 の充足である
- 満たす比は、文字が 4.5:1 (大きな文字は 3:1) ([WCAG 2.2 SC 1.4.3][])、UI 部品とその状態を見分けるのに要る部分と、内容の理解に要る図形の部分が、隣の色に対して 3:1 である ([WCAG 2.2 SC 1.4.11][])。無効な部品のように比を求めない対象は、それぞれの SC の例外が挙げる
- light と dark は別に測る。トークンの値がテーマごとに違うので、片方で満たした対がもう片方で割ることがある
- opacity variant (`bg-primary/10` など) が下地にある対は、その面も `--bg` に重ねて測る。下地との合成で比が変わる
- 比を書いた箇所を触るときは測り直す。[Understanding SC 1.4.3][] と [Understanding SC 1.4.11][] は計算値を丸めるなと地の文に書いており (WCAG 2.2 本体に記述は無い)、`3.70:1` と書いた時点で 3.7049 か 3.6951 かは復元できない
- 表示は切り捨てなので、2 桁の値が実際の比を上回ることはない。`4.59` と出た値が 4.6 を満たすことはない
- `--primary` の hue を変えるときは、候補の段を `src/styles.css` の `--primary` と `--primary-foreground` へ置き、`vp run contrast --theme light --bg '--background' --bg '--primary/80' --fg '--primary-foreground'` で測る。4.6 を下回る hue は light を `<hue>-900` にする (ADR-0024「有彩色のアクセントは light と dark で役割を反転させる」)
- placeholder の帯 (ADR-0025「段の選択」) の端は `vp run contrast` では出せない。`vp run contrast` は置いた値の比だけを返す。端は、`scripts/contrast/lib/contrast.ts` の `parseTokenTable` で読んだ表の `--placeholder` を、段の間を補間した値へ差し替えて `measurePair` で測り、L を掃引して求める。入力値との比は `--bg '--foreground' --fg '--placeholder'` で測る
- 比を計算できない入力は黙って通さず throw する。silent に通すと、画面に存在しない比が文書へ写る。throw する入力は次のとおり

| 入力                                                                                                                   | 扱い  |
| ---------------------------------------------------------------------------------------------------------------------- | ----- |
| `:root` / `.dark` の本体に `{` がある (入れ子、閉じ括弧が行頭に無い、値に `{` を含む宣言)                              | throw |
| セレクタが行頭に無い (`@media` が外から `:root` を包む形)                                                              | throw |
| sRGB のまま `none` が残る色 (`rgb(none 0 0)` と alpha の `/ none`。oklch や lab の `none` は変換で 0 に解決されて通る) | throw |
| 不透明度が十進数でない綴り (`--input/.5` / `--input/1e2`)                                                              | throw |
| `:root` / `.dark` に宣言として読めない行がある (カスタムプロパティでないものを含む)                                    | throw |
| いちばん下の下地が不透明でない                                                                                         | throw |

- 値に `{` を含む宣言 (`--shadow-preset: { x: 1px };`) を `:root` / `.dark` へ書くと、そのテーマの表ごと throw してどの対も測れなくなる。入れ子のブロックと区別していないためで、正しい宣言も弾く
- 測る対は呼ぶときに渡す。対の一覧は持たない。一覧を持つと、列挙漏れと、一覧が実際の描画と食い違う乖離の 2 つを抱え、どちらも検出する手段が無い
- `--placeholder` の色を見る検査は無い。動かすときは light と dark の両方で、placeholder を入力欄の背景と、値を入れた同じ欄の文字の 2 つに人が見比べる。`--background`・`--foreground`・`--popover`・`--card`・`--sidebar`・`--input` のどれかを動かしたら、ADR-0025 の帯を測り直す

### 実在の対を story で描く

既定の story が描かない組み合わせ (hover の tint など) は、実テキストとして描く story を `src/components/contrast.stories.tsx` に足し、axe の対象に入れる (ADR-0024「リポジトリが持つ検算は実描画と axe で行い、比を計算する story を持たない」)。比を計算する story は書かない。

### axe の比と突き合わせる

`vp run contrast` の比は、同じ色を渡せば axe の `getContrast` と一致する (「測り方の限界」)。突き合わせるときは、`measurePair` の結果を `toHex` で渡して次と比べる。継続して検査はしない。

```js
const { Color, getContrast } = (await import("axe-core")).default.commons.color;
const parse = (s) => {
  const c = new Color();
  c.parseString(s);
  return c;
};
getContrast(parse(toHex(measured.backdrop)), parse(toHex(measured.foreground)));
```

### placeholder の色を当てる

- `--placeholder` は `@theme inline` へ通さず、`:root` に置いて `@utility example-placeholder` で当てる。通すと `text-placeholder` や `data-placeholder:text-placeholder` まで生成され、`select` の実テキストへ当てられる。utility を生やさない値は `@theme` でなく `:root` へ置くのが公式の基準である ([Tailwind CSS docs「Theme variables」][] の Why `@theme` instead of `:root`?)
- 消費側からの上書きは決定的でない。`cn` は tailwind-merge の既定の設定から作った表で衝突を判定するので ([cn の README][] の Credits)、`@utility` で作った `example-placeholder` を知らない。`<Input className="placeholder:text-foreground" />` は両方の class を載せたまま出荷され、詳細度が同じ (0,1,1) なので、どちらが勝つかは CSS のソース順で決まる

### 列幅の決まる部品を測る

`table-fixed` と `min-w-[N]` を持つ部品は、列幅の配分を計算で予測してから、境界の viewport (N の直下) でも実測する。広い幅だけで測ると、狭い幅で列幅が最小化しても気付けない。

### scan の効果を測る

`src/styles.css` の `source()` を外した場合と比べるときは、`source()` を外して `vp build` を 2 回回し、CSS の出力を比べる。scan を絞る理由は「scan と `theme(static)` の範囲」にある。

### Storybook のカタログに混ざるトークンを数える

カタログの Radius と Typography に並ぶトークンのうち、`src/styles.css` が定義していない既定 theme のトークンは、`node_modules/tailwindcss/theme.css` の宣言から `src/styles.css` の宣言を引き、カタログが並べる接頭辞で絞って数える。

```bash
comm -23 <(grep -oE -- '--[a-z0-9-]+:' node_modules/tailwindcss/theme.css | sort -u) <(grep -oE -- '--[a-z0-9-]+:' src/styles.css | sort -u) | grep -E '^--(radius|font)'
```

- 絞る接頭辞は、`src/components/tokens.stories.tsx` の `byPrefix` が並べるものに合わせる。カタログに区分を足したら、ここにも足す
- utility が参照している既定のトークン (`font-mono` など) は `theme(static)` が無くても並ぶので、出力は `theme(static)` で増えた分より多い
- `comm` の出力には既定の `--color-*` も残るが、カタログには出ないので数えない (出ない理由は「scan と `theme(static)` の範囲」)

## explanation

### 兄弟の間隔を親の gap に置く理由

間隔の持ち主を親にすると、子は自分が並ぶ文脈を知らなくて済む。子が margin で間隔を持つと、同じ部品を別の並びに置いたときに間隔が付いて回る。

### 比の測り方を置いた理由

ADR-0024 の Context は、上流生成物の値を oklch から sRGB へ変換し、alpha を持つ値は下地へ合成してから比を取ったと書く。その変換器 (`scripts/contrast/`) をリポジトリに置くのは、測り方が無いと文書の数値を誰も追試できず、トークンを動かしたあとの再測もできないためである。

書き写した比はトークンに追随しない。2026-09-21 にトークンを刷新したとき、`src/components/parts/segmented-radio-group.tsx` と `src/components/parts/data-table.tsx` に書き写していた 3 箇所が古いまま残り、別の文書と `data-table.tsx` が `opacity-50` の比を別の値で書いていた (同じ主張を 2 箇所へ写したため)。

そこで測り方をリポジトリへ置き、動く数値は文書から落とし、検査は作らない。

| 物                                             | 置き場所                                    |
| ---------------------------------------------- | ------------------------------------------- |
| トークン表のパース / 色の解決 / 合成 / WCAG 比 | `scripts/contrast/lib/contrast.ts`          |
| 同上の単体テスト                               | `scripts/contrast/lib/contrast.test.ts`     |
| 引数の解釈と出力行の組み立て                   | `scripts/contrast/lib/contrast-cli.ts`      |
| 同上の単体テスト                               | `scripts/contrast/lib/contrast-cli.test.ts` |
| トークンの SSOT のパス                         | `scripts/contrast/lib/styles-css.ts`        |
| 例外の連鎖を 1 行にする                        | `scripts/contrast/lib/describe-error.ts`    |
| ファイル読みと終了コード                       | `scripts/contrast/report.ts`                |
| 呼び出し口                                     | `vite.config.ts` の `run.tasks.contrast`    |

- テストは `scripts-tools` project が拾う。`include` を拒否リストにしている理由は `docs/guides/testing/check-scripts.md`「検査スクリプトを分けて置く理由」にある
- 検査は作らない。トークンを動かしても何も落ちない。a11y の合否は `src/components/contrast.stories.tsx` の axe が持つ (ADR-0024「リポジトリが持つ検算は実描画と axe で行い、比を計算する story を持たない」)。この変換器は story ではなく合否も持たないので、その決定と両立する。単体テストが落ちるのは変換器が壊れたときで、配色の可否を判定しているのではない。測るのは文書へ書く値を人が選ぶためである

先行例 (2026-09-22 調査)。デザインシステム 20 件 (うち 2 件は対象リポジトリを特定できず未確認) と、ブラウザで色を解決する手法、文書の数値をテストで固定する手法を調べた。

| 観点                                 | 結果                                                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| トークンの対を CI で検算する         | `primer/primitives` のみ。手書きの配列 ([Primer Primitives の `colorContrast.config.ts`][]) を workflow が回す |
| 対の列挙漏れを機械で検出する         | ゼロ。Primer を含め全てレビューに依存する                                                                      |
| ブラウザで実描画して測る             | ゼロ。`carbon` と `baseweb` は axe の `color-contrast` を切っている (理由の記述なし)                           |
| 文書の数値をトークンと同期させる     | Primer のみ。Storybook が表示時に計算関数を呼び、数値を文書へ書き写さない                                      |
| 文書の地の文の数値をテストで固定する | 見つからない。doctest 系は文書内の実行例の出力を見るもので、地の文は対象外                                     |

比べた案は次のとおり。

| 案                                   | 内容                                                 | 採否     | 理由                                                                                                                                    |
| ------------------------------------ | ---------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 測り方を置き、動く数値を落とす       |                                                      | 採用     | 維持する一覧を持たない。既存規範 (ADR-0001「数値の階層」) の適用で済む                                                                  |
| 台帳型                               | 対と期待値と記載ファイルを持ち、再計算と突き合わせる | 却下     | 数値の写しが 3 箇所へ増える。台帳が描画のモデルになり、`text-foreground/60` を `/70` に変えても緑で通る                                 |
| マーカー型                           | 数値の隣に対の定義を置き、文書を走査して突き合わせる | 却下     | 台帳より軽いがモデルの乖離は同じく残る。先行例も無い                                                                                    |
| 重複削除のみ                         | 装置を足さず写しを 1 つにする                        | 部分採用 | 比の主張を 1 箇所に持つ規範 (「残す数値と落とす数値」) として取り込む。単独では測り方の欠落が残る                                       |
| ブラウザの canvas で測る             | 1x1 canvas へ塗って `getImageData` で読む            | 却下     | 先行例ゼロ。Brave ([brave/brave-browser#10000][]) と Firefox が読み取り結果へノイズを混ぜるため chromium 固定に依存する                 |
| トークン定義に要求比を持たせ段を解く | Material 型                                          | 却下     | 生成の仕組みごと持つことになり、上流生成物を土台とする ADR-0024「土台は空ファイルへの生成物とし、自作分を載せ直す」と衝突する           |
| 現状維持                             |                                                      | 却下     | 書き写した比の陳腐化が 4 件あった (2026-09-21)                                                                                          |
| axe の算法へ寄せる                   | `axe.commons.color` を使うか、その算法を再現する     | 部分採用 | 8bit へ落とす点は [WCAG 2.2「relative luminance」][] の定義どおりなので採る。層ごとの丸め・ブレンドモード・影・DOM のスタックは採らない |

### 色の解決に colorjs.io を使う理由

色の解決は `colorjs.io` を devDependency に宣言して使う。`axe-core` が同梱する同じライブラリ ([axe-core の `LICENSE-3RD-PARTY.txt`][]) を `axe.commons.color` 経由で呼ぶ形は、次の 2 点で採らない。

| 採らない理由                                                                                                                                                                                                                           | 出典                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `axe.commons` は `axe.run` の外で呼ぶ前提の名前空間ではない。外で安全なものは `axe.utils` 側だとメンテナが定義している                                                                                                                 | [dequelabs/axe-core#2731][]                                |
| colorjs は `axe.js` へインライン展開され、axe が自前の patch (`CSS.supports` の呼び出しの guard、Prototype.js との衝突の回避) を当てた形で入っていた (2026-10-10、axe-core 4.14.0)。パッケージマネージャで版を差し替える手段が無かった | [dequelabs/axe-core#5422][] と [dequelabs/axe-core#5313][] |

- 2026-10-10 に確かめた `axe-core@4.14.0` は `colorjs.io` 0.7.1 を同梱し、`none` を 0 として解決していた ([CSS Color 4「“Missing” Color Components and the none Keyword」][] の「a missing component behaves as a zero value」)。この変換器 (`resolveSrgb`) は、sRGB のまま渡された `rgb(none 0 0)` と alpha の `/ none` では 0 とせずに throw する。理由は `scripts/contrast/lib/contrast.ts` の `resolveSrgb` のコメントにある (2026-10-10 に確認)
- `@asamuzakjp/css-color` も候補に挙がった。不透明色では Chrome と完全に一致するが、`color-mix` を含む値では canvas の読み取りと一致しない。合成を自前で持つ点は `colorjs.io` と変わらず、`axe-core` が採用している側を選んだ

### 8bit へ丸める位置

- 比を出す前に、重ね終わった色を 8bit へ落とす。[WCAG 2.2「relative luminance」][] は `RsRGB = R8bit/255` と定義しており (Note 2 は 0.03928 からの差し替えを説明する)、輝度の式へ入れるのは 8bit で表された色である。丸めずに測ると定義から外れる
- 丸めるのは重ね終わった後の 1 回だけにする。ブラウザは面を float で重ねてから 1 回ラスタライズするので、画面に出るのはその 1 回ぶんの色である。axe は `Color` が内部で 8bit を持つため層ごとに丸まるが、これは実装の都合で、定義が要求する形ではない
- [Understanding SC 1.4.3][] の「the computed values should not be rounded」は比の丸めを禁じる文で、色には掛からない。出た比は丸めない

### 残す数値と落とす数値

出てくる数値は 4 種類に分かれ、扱いが違う。判定軸は ADR-0001「数値の階層」の ADR の行である。

| 種別 | 中身                                                                   | `src/styles.css` から再計算できるか | 扱い                                  |
| ---- | ---------------------------------------------------------------------- | ----------------------------------- | ------------------------------------- |
| A    | 現在のトークンの対                                                     | できる                              | 書き写さない                          |
| B    | 一時点の外部観測 (上流既定値、palette の hue 表、回帰として固定した値) | できない                            | 日付つきで残す                        |
| C    | 閾値定数 (4.5:1 / 3:1)                                                 | 動かない                            | 書いてよい                            |
| D    | 判断の根拠を兼ねる数値 (案を比べた比、値を選んだ帯)                    | できるものもある                    | 日付を添えて残し、消さない (ADR-0001) |

D に当たるかを先に見る。再計算できても、消すと判断の論証が成り立たなくなる数値は D である。それ以外の種別は「上流の話か」ではなく「ツールで再現できるか」で決める。上流が生成した色でも、同じ値のトークンがこのリポジトリに在れば再現でき、種別 A として扱う (`blue-700` は `--chart-4`、`blue-800` は dark の `--chart-5`)。

残している数値は次のとおり。

| 場所                                                             | 残す理由                                                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| ADR-0024 の Context の上流既定値の表                             | 種別 B。本リポジトリのトークンではないので再計算できない                                                       |
| ADR-0024 の palette の hue 表                                    | どの hue を 1 段下げるかの論証そのもの。上流 palette の値なので本リポジトリの変更では動かない                  |
| ADR-0025 の段の表と、値と帯 (L) の表                             | 判断の根拠を兼ねる数値 (ADR-0001)。base color の段が両方を満たさないことと、値が帯の中ほどにあることを追試する |
| ADR-0025 の Consequences の、課さなかった面の比                  | 判断の根拠を兼ねる数値 (ADR-0001)。その面を課さなかった理由で、消すと課さない判断を追試できない                |
| `src/components/parts/segmented-radio-group.test.tsx` の回帰の値 | 過去の観測として固定したもの                                                                                   |
| `src/styles.css` の段を選んだ理由のコメント                      | 種別 B。上流が生成した段 (blue-700 / mist-500 / blue-800) の比で、本リポジトリの値ではない                     |

- 比の主張を持つのは 1 箇所とし、他は文書番号か見出しで指す。同じ主張を 2 箇所に書くと、片方だけが直されて食い違う
- 数値を落とした箇所は、主張が正しいかを人が確かめる契機を失う。落とすのは主張が残る箇所に限る
- 文書とソースに残った比の洗い出し方は `docs/guides/writing-docs.md`「文書に書いた比を数え直す」にある

### 測り方の限界

- トークンを動かしたときに鳴るものは無い。残した数値の陳腐化は機械では検出しない。代わりに再測が 1 コマンドになる
- 測る対は人が渡す。「この対を測り忘れた」は検出できない。先行例も解いていない
- 同じ色を渡すと axe の `getContrast` と比が一致した。2026-10-10 に axe-core 4.14.0 と実トークン 6,156 対 (不透明なトークンどうしの対を、前景の alpha 1・0.6・0.3 で重ねたもの) で突き合わせ、差はゼロだった。手順は「axe の比と突き合わせる」
- `colorjs.io` の版が上がると値が変わりうる。`toGamut` の `method: "clip"` は axe-core の `Color.parseString` に合わせたものである ([dequelabs/axe-core#4908][] がガマット外の oklch をブラウザに合わせた)。2026-10-10 に axe-core 4.14.0 と、ガマットの外を含む oklch 1,755 色で比を突き合わせ、差は 3e-14 以下だった
- 残る違いは丸める位置である。axe は層ごとに丸め、この変換器は重ね終わった後の 1 回だけ丸める。半透明を重ねた対では SC の判定が割れうる
- 画面の比と一致するとは限らない。axe はブラウザで `mix-blend-mode`・`text-shadow`・祖先の `opacity`・要素の重なりまで畳むが、この変換器は `--bg` で渡された面だけを重ねる
- 単体テストが固定するのは axe の `getContrast` との一致で、要素のスタックを畳んだ後の報告値は node では再現できない
- 計算が寄りかかっている前提は `scripts/contrast/lib/contrast.ts` の docstring が持つ

### scan と `theme(static)` の範囲

`src/styles.css` の `@import "tailwindcss" source("../src")` で scan の対象をアプリのソースへ絞る。`src/` の外に置く Void の規約のディレクトリ (`pages/` など) は、同じファイルの `@source` で足す。全トークンを出力させる `theme(static)` は `.storybook/preview.css` にだけ掛け、本番の CSS には載せない。

デザイントークンは `src/styles.css` の `@theme` と `:root` が SSOT で、Storybook のトークンの story (`src/components/tokens.stories.tsx`) は値を書き写さず、CSSOM から読んで一覧する。公式の `ColorPalette` は色値を MDX へ書き写し、専用 addon は `styles.css` へ注釈コメントを要するので、どちらも SSOT と二重管理になる。

- Tailwind は既定で、utility から参照されている変数だけを出力する ([Tailwind CSS docs「Theme variables」][] の Generating all CSS variables)。`inline` は utility へ値を直接埋め込むため、`rounded-*` の utility を書いても対応する変数を読む rule が生まれない。実際に使っているトークンでも、CSSOM から読む一覧からは消える
- どの変数が出力に残るかは Tailwind の source scan の結果で決まる。scan は既定でリポジトリ全体を読み、Markdown も対象にする ([Tailwind CSS docs「Detecting classes in source files」][] の Which files are scanned) ため、scan を絞らないと、Markdown に書いた名前も「使用中」と判定され、その utility や変数が出力に残る
- `.storybook/preview.css` は `src/styles.css` を `@import "../src/styles.css" theme(static);` で読み直す ([Tailwind CSS docs「Preflight」][] の Disabling Preflight、[tailwindlabs/tailwindcss#16514][])。`theme()` は import 単位で効くため、本番の CSS は `static` の分を持たない ([tailwindlabs/tailwindcss#16514][]、[Tailwind CSS の `index.ts`][] の `@media theme(…)` の処理)
- 代償は、`src/styles.css` が定義しておらず utility も参照していない既定 theme のトークンまで、カタログの Radius と Typography に並ぶことである。Colors は `--color-*: initial` が既定の色を消しているので増えない。混ざるトークンの数え方は「Storybook のカタログに混ざるトークンを数える」にある

| 案                                                                     | 評価                                                                                                                                                                  | 採否     |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| scan を既定のまま (リポジトリ全体) にする                              | Markdown に書いた名前まで「使用中」と判定され、本番 CSS に残る                                                                                                        | 却下     |
| `@source not` で除外を並べる                                           | symlink (`.claude/skills` は `.agents` を指す) と、後から増える置き場を取りこぼす。絞る側を書けば、対象に入れ忘れた場所は utility が生成されないことで気付ける        | 却下     |
| `styles.css` に `static` を付ける                                      | 未参照の宣言が本番 CSS へ乗り、この template から作られる全プロジェクトが払う。差の測り方は `@theme inline` と `@theme static inline` を入れ替えて `vp build` を 2 回 | 却下     |
| トークン名を `styles.css` のソースから読み、`static` を使わない        | `static` が無いと未出力の変数は `getComputedStyle` で解決できず、名前だけが並ぶ                                                                                       | 却下     |
| `__unstable__loadDesignSystem` でビルド時に列挙し、`static` を使わない | `@tailwindcss/node` が export するが、名前のとおり安定 API ではないと明示されている                                                                                   | 却下     |
| scan を `src` に絞り、`static` を Storybook の CSS だけに掛ける        | 本番 CSS は Markdown 由来の変数と `static` の分を持たず、Storybook のカタログには全トークンが出る                                                                     | **採用** |

## 出典

本文の出典の名前がリンクになっている。名前と URL の対応は、この節のソースにあるリンクの定義が持つ。shadcn-ui/lint docs の「no-restyle」と「Rules」は `@shadcn/lint` 0.2.5 に固定した版を指し、引いた Limits と Contracts は 2026-11-23 にその版の原文と照らした。cn の README は cn 0.5.2 に固定した版を指し、2026-11-23 に原文と照らした。WCAG 2.2 の SC の文言は 2026-10-05 に原文と照らした。

本文は引かないが、調べたときに読んだもの:

- [CSS Color 4「Resolving `<color>` Values」][] (oklch の computed value は oklch のまま)

[shadcn docs「Button」]: https://ui.shadcn.com/docs/components/base/button
[shadcn の `button-example.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/registry/bases/base/examples/button-example.tsx
[shadcn skill「Customization & Theming」]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/skills/shadcn/customization.md
[shadcn skill「Styling & Customization」]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/skills/shadcn/rules/styling.md
[shadcn docs「Data Table」]: https://ui.shadcn.com/docs/components/base/data-table
[Tailwind CSS docs「Styling with utility classes」]: https://tailwindcss.com/docs/styling-with-utility-classes#using-components
[shadcn の `button.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/registry/bases/base/ui/button.tsx
[shadcn-ui/lint docs「require-static-classes」]: https://github.com/shadcn-ui/lint/blob/%40shadcn/lint%400.2.5/docs/rules/require-static-classes.md
[shadcn-ui/lint docs「no-restyle」]: https://github.com/shadcn-ui/lint/blob/%40shadcn/lint%400.2.5/docs/rules/no-restyle.md
[shadcn-ui/lint docs「Configuring your design system」]: https://github.com/shadcn-ui/lint/blob/%40shadcn/lint%400.2.0/docs/design-systems.md
[shadcn-ui/lint#4]: https://github.com/shadcn-ui/lint/issues/4
[shadcn-ui/lint#18]: https://github.com/shadcn-ui/lint/issues/18
[shadcn-ui/lint docs「Rules」]: https://github.com/shadcn-ui/lint/blob/%40shadcn/lint%400.2.5/docs/rules.md
[Understanding SC 1.4.3]: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
[Understanding SC 1.4.11]: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
[WCAG 2.2 SC 1.4.3]: https://www.w3.org/TR/WCAG22/#contrast-minimum
[WCAG 2.2 SC 1.4.11]: https://www.w3.org/TR/WCAG22/#non-text-contrast
[Tailwind CSS docs「Theme variables」]: https://tailwindcss.com/docs/theme
[Primer Primitives の `colorContrast.config.ts`]: https://github.com/primer/primitives/blob/f48bc063f7bc0fb3e447386a8c259650ce46dea8/scripts/colorContrast.config.ts
[brave/brave-browser#10000]: https://github.com/brave/brave-browser/issues/10000
[WCAG 2.2「relative luminance」]: https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
[axe-core の `LICENSE-3RD-PARTY.txt`]: https://github.com/dequelabs/axe-core/blob/v4.14.0/LICENSE-3RD-PARTY.txt
[dequelabs/axe-core#2731]: https://github.com/dequelabs/axe-core/issues/2731
[dequelabs/axe-core#5313]: https://github.com/dequelabs/axe-core/issues/5313
[dequelabs/axe-core#5422]: https://github.com/dequelabs/axe-core/pull/5422
[CSS Color 4「“Missing” Color Components and the none Keyword」]: https://www.w3.org/TR/css-color-4/#missing
[dequelabs/axe-core#4908]: https://github.com/dequelabs/axe-core/pull/4908
[Tailwind CSS docs「Detecting classes in source files」]: https://tailwindcss.com/docs/detecting-classes-in-source-files
[Tailwind CSS docs「Preflight」]: https://tailwindcss.com/docs/preflight
[tailwindlabs/tailwindcss#16514]: https://github.com/tailwindlabs/tailwindcss/pull/16514
[Tailwind CSS の `index.ts`]: https://github.com/tailwindlabs/tailwindcss/blob/v4.3.3/packages/tailwindcss/src/index.ts
[CSS Color 4「Resolving `<color>` Values」]: https://www.w3.org/TR/css-color-4/#resolving-color-values
[cn の README]: https://github.com/shadcn-ui/cn/blob/cn%400.5.2/README.md#credits
[Void docs「Pages Adapters」]: https://github.com/voidzero-dev/void/blob/v1.11.0/docs/reference/api/pages.md#react-runtime
