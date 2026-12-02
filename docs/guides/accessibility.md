# アクセシビリティ

axe の検査の置き場所と読み方、抑制の書き方、読み上げの通知の書き方、クライアント遷移の伝え方とページの title と見出しの持たせ方と、accessible name・色以外の手がかり・ナビゲーション・ダイアログの閉じる手段の組み方を持つ。

| 決定                                                                                                                                                 | ADR      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| セマンティックトークンの値は上流生成物を土台とし、乖離は WCAG の実測と palette の段で決める                                                          | ADR-0024 |
| placeholder には例示だけを置き、色を専用トークンへ切る                                                                                               | ADR-0025 |
| 状態の通知は常時 mount の live region に集約し、項目の状態は静的テキストと `aria-disabled` で持つ                                                    | ADR-0026 |
| ページは URL の変化で作り直さず、取得結果の入れ替わりはページの effect が loader の props の入れ替わりで通知し、直前に通知した条件と同じなら出さない | ADR-0027 |
| a11y の自動検査は story を `error` でテーマごとに走らせ、`incomplete` はどちらの層でも合否に入れない                                                 | ADR-0028 |
| Void の遷移は router の path の変化で検出し、新しいページの見出しへの focus と title の読み上げで伝える                                              | ADR-0049 |
| 検索の条件は、打鍵が止まったときと Enter で URL に replace で書き、loader は読み込みの失敗と見つからない行を値で返す                                 | ADR-0057 |

## explanation

### 層ごとの役割

同じ axe を回す層が複数あるのは重複ではない。見る対象と、落ちたときに直す場所が違う。

| 層                      | 見るもの                                                                       | 落ちたら直す場所 |
| ----------------------- | ------------------------------------------------------------------------------ | ---------------- |
| `jsx-a11y` (静的 lint)  | JSX の字面。custom 部品 (`<Button>` など) の中身は見ない                       | その JSX         |
| devtools の a11y パネル | 触った画面。自動では実行しない                                                 | 気付いた人が起票 |
| story の axe            | 部品が取りうる状態。操作の後も `play` で見る                                   | 部品か story     |
| ブラウザテストの axe    | story を置けないページと文書全体。ランドマーク構造など、部品へ分解できないもの | そのケースの実装 |

境界は「操作の前か後か」ではない。story も `play` で操作の後の状態を見る (`docs/guides/storybook.md`「カタログと play の範囲」)。分かれるのは置ける場所である。`.storybook/main.ts` の `stories` は `src/components/**` しか見ないので、ページと文書全体は story にできない。ランドマーク構造は部品へ分解できず、ブラウザテストでしか押さえられない。両方要る。

ブラウザテストの axe が画面を見るのは、`expectNoA11yViolations` を書いたケースだけである。書いていない画面は、devtools の a11y パネルで触りながら確かめる。

部品の registry 乖離のガードで規則を 1 つだけ測るときは、`axe.run` の `runOnly` を直接呼び、その規則で合格した要素が狙った要素と一致することまで求める (`src/components/ui/calendar.test.tsx`)。対象の要素が決まった部品のガードで、画面を見る層ではないので、`expectNoA11yViolations` と ADR-0028 の層の対象外である。`incomplete` は、狙った要素が合格に入らないことで捕まえる。

### axe の緑が意味しないこと

axe の結果が緑でも、「測った」ことも「WCAG を満たした」ことも意味しない。緑を測った証明とせず、測った件数を別に要求する。

- `passes` に入ったことは「測った」の証明にならない。2026-09-21 に読んだ axe-core 4.13.0 の `axe.js` では、`color-contrast` は画面に出ていない要素を合格にしていた (`_isVisibleOnScreen` の分岐、`messageKey: 'hidden'`)。この空振りは `passes` にも数えられるので、`passes` の件数を見ても捕まえられない
- この形は axe に固有ではない。前件が成立しないまま成立する assertion は vacuous pass と呼ばれ、定石は「失敗を厳しくする」ではなく「実際に測った件数が 0 でないことを別に要求する」である
- `expectNoA11yViolations` (`src/test/a11y/a11y.ts`) の `passes.length > 0` はその粗い版で、ルール単位では見ていない。捕まえるのはルールが 1 つも走らなかった場合 (対象が空、設定で全ルールが外れた) だけで、`hidden` の空振りは捕まえない
- `passes` の件数を要求するのはブラウザテストの層だけで、story の層 (`addon-a11y`) は `passes` を見ない。story の層で空振りの緑を落とすものは無い

| 案                                                       | 評価                                                                                                                                                                  | 採否     |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `violations` が 0 件なら合格とする (`addon-a11y` の既定) | ルールが 1 つも走らなかった場合 (対象が空、設定で全ルールが外れた) も緑になる                                                                                         | 却下     |
| 測った件数 (`passes`) が 0 でないことを別に要求する      | ルールが 1 つも走らなかった場合を落とせる。`expectNoA11yViolations` に 1 行で入る。画面に出ていない要素の合格 (`color-contrast` の `hidden`) は、この形でも捕まえない | **採用** |

- 緑を静かに壊す設定が 2 つある。どちらも既定では無効なので、触らない

| 設定                                                 | 起きること                                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultTypes`                                        | 含まれない group の `nodes` を 1 件までに減らす ([axe-core docs「API」][] の Options Parameter の `resultTypes`)。`incomplete` の件数が黙って過少になる |
| `contrastRatio.normal.minThreshold` / `maxThreshold` | 比が範囲外のとき合格になっていた (2026-09-21 に読んだ axe-core 4.13.0 の `axe.js` の evaluate の冒頭)                                                   |

- axe が担当するのは WCAG の一部だけである。2026-10-10 に `axe-core@4.14.0` で数えると、全 105 ルールのうち既定で走るのは 90 ルールで、それが受け持つ SC は 21 である。既定で走るルールは、`enabled: false` のルールと `experimental` のタグを持つルールを除いたもので、SC はそのルールに付いた `wcag111` の形のタグの種類で数える。[axe-core の `README.md`][] は「平均 57% を自動検出」と書く。色に関わる範囲は特に狭い

| SC                      | axe のルール                                                                                                                                                                                            | 代わりに押さえるもの              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 1.4.3 (文字 4.5:1)      | `color-contrast` 1 つ                                                                                                                                                                                   | —                                 |
| 1.4.11 (非テキスト 3:1) | 0 ルール                                                                                                                                                                                                | トークンの値を人が測る (ADR-0024) |
| 1.4.1 (色の使用)        | `link-in-text-block` だけ                                                                                                                                                                               | 本文中のリンク以外は見ない        |
| `::placeholder`         | 2026-10-10 時点 (`axe-core@4.14.0`) の記録では、評価しなかった。値が空の入力欄は要素の `color` で測り、基準に届かなければ incomplete (`emptyValue`)、届けば合格にしていた ([dequelabs/axe-core#5359][]) | 人が見比べる (ADR-0025)           |

### `incomplete` は混成のバケツ

axe の `incomplete` は「判定できなかった」だけを意味しない。技術的に判定できなかったもの、ルールが JavaScript のエラーで落ちたもの、失敗にするのをためらって人の確認へ回したものが混ざる。件数ゼロを条件にすると、この 3 つを区別せずに落とすことになる。`incomplete` は story でもブラウザテストでも合否に入れない (ADR-0028)。

### 比は実際に載る面ごとに測る

同じ文字色でも、載る面によって比が変わる (ページ直下、ダイアログの中、`bg-input/30` の入力欄の中)。[WCAG 2.2「contrast ratio」][] の note は、背景を「そのテキストが通常の利用で実際に載る背景」とし、評価の対象を "color pairs ... an author would expect to appear adjacent in typical presentation" と複数形で書く。テーマやダイアログの面は typical presentation に入るので、面ごとに測る。導き方の詳細は ADR-0025 が持つ。

### 抑制を出た story に置く理由

| 案                                                         | 評価                                                                  | 採否     |
| ---------------------------------------------------------- | --------------------------------------------------------------------- | -------- |
| 出た story の `parameters.a11y` に、理由と出口を添えて置く | 抑制の範囲がその story に閉じ、外せる条件が抑制の隣に残る             | **採用** |
| `.storybook/preview.tsx` でルールをグローバルに無効化する  | 全 story でその規則が働かなくなり、後から足した部品の違反も出なくなる | 却下     |

- `context.exclude` で外した要素は、その story ではどの規則の対象からも外れる。外した理由と出口は story 側のコメントが持つ

### a11y の検査を tag で分ける理由

a11y の検査は、ブラウザテストの中に 2 種類が混ざっている。a11y だけを問う専用のテストと、挙動テストの途中に置いた assert (楽観更新中の行、削除中の行のように、操作の途中にしか無い状態を測るもの) である。分けたいものを分解すると、プロセスを分ける必要があるのは 1 行だけになる。

| 分けたいもの                    | 手段            | 追加の描画 |
| ------------------------------- | --------------- | ---------- |
| 関心 (アクセシブルか / 動くか)  | テスト名と tag  | 無し       |
| 実行 (a11y だけ走らせる)        | `--tags-filter` | 無し       |
| runner の設定 (timeout / retry) | tag の定義      | 無し       |
| プロセス                        | project         | 増える     |

- [Vitest docs「Test Tags」][] の When to reach for tags は、tags を多数のファイルに散る横断カテゴリとカテゴリ単位の `timeout` / `retry` に、Test Projects をファイルごとに runner の設定 (isolation / pool / environment) が違うときに割り当てる。a11y の検査は runner の設定が挙動テストと同じで、横断カテゴリに当たる
- 専用の project は足さない。足すとそのぶん描画が増える。tag の定義は `timeout` / `retry` を持てる ([Vitest docs「tags」][] の `TestTagDefinition`) ので、project を選ぶ理由 (runner の設定と単独実行) は tag 側で満たせる
- tag は `it` 単位で付ける。a11y の `it` は挙動テストと同じ `describe` の中に混ざっているので、`describe` の単位では分けられない
- 専用のテストファイルへ分けない。テストの置き場所は壊れる原因で分けており、a11y の検査は挙動テストと同じ原因で壊れる
- 何もしない形も採らない。どれが a11y の問いかが読めず、a11y だけを単独で走らせられない

### クライアント遷移を伝える仕組み

クライアント遷移では文書が読み込み直されず、スクリーンリーダーは新しいページを読み始めない。`src/components/route-announcer.tsx` の `RouteAnnouncer` が遷移を見て、次の 2 つを行う。伝える遷移と、focus を奪わない条件は ADR-0049 が決める。

| 行うこと                                                                 | 使うもの                                              | 利用者に起きること                                                                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `useRouter().path` が変わった描画で、新しいページの見出しへ focus を移す | `src/lib/focus-page-heading.ts` の `focusPageHeading` | スクリーンリーダーは見出しを読み、キーボードの次の Tab は新しいページの先頭から始まる |
| `useNavigation()` が idle に戻った描画で、`document.title` を読み上げる  | `announce()` (`src/lib/live-announcer.ts`)            | focus の届かない場面の補いになる                                                      |

- `RouteAnnouncer` は `pages/layout.tsx` の `<main>` の外に置く。`<main>` の中は全画面の error boundary が包むので、中に置くと失敗の表示に置き換わったときに検出が止まる
- focus の移し先は、失敗の見出しの印 (`data-status-heading`。`src/components/parts/status-heading.tsx` の `StatusHeading` が付ける) を持つ要素、無ければ文書順で最初の `<h1>` である。どちらも無いと `<body>` へ移し、`console.warn` を出す
- 移し先の見出しには `tabindex="-1"` を付け、focus の枠は出さない。理由は ADR-0049 にある

### `head()` を持たないページの title

Void は title を、ページの `head()`、middleware の `headDefaults`、`void.config.ts` の `head` の順に探し、最初に見つかった値を使う ([Void docs「Head Management」][] の Precedence: "Page wins."。2026-11-02 時点 (Void 1.4.0) の記録では、`packages/void/src/pages/head.ts` の `resolveHead` は `pageHead?.title ?? middlewareHead?.title ?? configHead?.title` だった)。クライアント遷移でも同じ値に書き換わる ([Void docs「Head Management」][] の Client-side updates)。

このテンプレートの middleware は title を返さず、`void.config.ts` の `head.title` はアプリ名だけである。そのため `head()` を持たないページの title はアプリ名だけになり、ホームと同じ文字列になる。ページ名の付け忘れは、型でも実行時の例外でも現れない (ADR-0049「title の組み方」)。

### `ItemGroup` をネイティブのリストで組む理由

[shadcn docs「Item」][] は `ItemGroup` を、`Item` を束ねて list of items を作る部品と書く (冒頭の "Group it with the `ItemGroup` component to create a list of items." と Group の節の "Use `ItemGroup` to group related items together."。shadcn 4.21.0 の `item.mdx`)。ただし、リストとしてのマークアップ (`ul` / `li` や `role`) は示さない。registry の `ItemGroup` は `role="list"` を持つが `Item` は `listitem` にならず、空のリストとして読まれる ([shadcn-ui/ui#11532][])。上流には、`ItemGroup` から `role="list"` を外し、リストとして読ませたいときは `role="list"` と `role="listitem"` を足す形を docs に書く PR がある ([shadcn-ui/ui#12085][]、2026-10-01 作成、2026-10-02 時点で open)。

| 案                                                              | 評価                                                                                                                  | 採否     |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------- |
| `render={<ul />}` と `render={<li />}` の対で組む               | タグがリストの意味を持ち、`jsx-a11y/prefer-tag-over-role` に通る。[shadcn-ui/ui#12085][] が入っても組み方は変わらない | **採用** |
| registry の既定 (`role="list"` の div) のまま使う               | 空のリストとして読まれる ([shadcn-ui/ui#11532][])                                                                     | 却下     |
| `role="list"` と `role="listitem"` を足す (#12085 の docs の形) | `jsx-a11y/prefer-tag-over-role` が止める                                                                              | 却下     |

### accessible name の節を落とし穴に絞る理由

名前の要件は WCAG と WAI-ARIA が、ロールごとの作法は APG が持つ。どちらも条件 (SHOULD と MAY の区別、ネイティブの要素の扱い、例外) が細かく、ガイドの言葉で要約すると条件を落とすか、作法を要件と同じ重さで書いてしまう。APG は自身を、規格を満たす作り方の一つを示す informative な資料と位置づける。そこでこの節は、要件と作法を原典に任せ、このリポジトリの部品 (Base UI と registry) を使うときの落とし穴と、名前を壊さないための確かめ方だけを書く。部品の挙動はソースか実測で確かめた事実として書く。

### メニューのグループの見出しを強制しない理由

見出しの無いグループは、画面では区切り線でしか分かれず、支援技術にも区切りだけが伝わる。晴眼の利用者と支援技術の利用者が得る情報は同じで、区切りで分ける形は [APG「Menu and Menubar Pattern」][] が示す形である。group の名前は [WAI-ARIA 1.2][] でも必須ではない (group role の特性に Accessible Name Required が無い)。

| 案                                         | 評価                                                                                                                                                     | 採否     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 見出しの要否をグループごとに決める         | [shadcn docs「Dropdown Menu」][] の Usage と同じ形。[Base UI docs「Menu」][] も Group labels を足せる部品として書き、必須にしない                        | **採用** |
| 2 グループ以上なら全グループに見出しを置く | 公式の例で全グループに見出しを置くのは Base UI の Group labels のデモだけで、a11y の要件ではない。見出しの有無は画面の設計で、名前を補う判断とは別である | 却下     |

## how-to

### a11y の tag を付ける

1. axe で「アクセシブルか」を問うテストに `it(名前, { tags: ["a11y"] }, fn)` を付ける ([Vitest docs「Test Tags」][])。tag の定義は `tooling/test/browser-project.ts` の `test.tags` にある。定義に無い tag を付けたテストは、エラーで落ちる ([Vitest docs「strictTags」][] の既定 `true`)
2. 単独で走らせるときは `vp test run --tags-filter a11y`、外すときは `--tags-filter '!a11y'` ([Vitest docs「Test Tags」][])
3. 挙動テストの途中の状態を測る `expectNoA11yViolations` には `a11y` の tag を付けない。その状態は操作の途中にしか無く、専用のテストへ降ろすと操作の再現が重複する。assert の近くに、`a11y` の tag を付けない理由を書く
4. `expectNoA11yViolations` を呼ぶテストには、専用のテストか挙動テストかを問わず `axe` の tag を付ける。`vp run a11y:incomplete` がこの tag で絞る。付け忘れると helper が落ちる

- `--tags-filter '!a11y'` で外しても、挙動テストに相乗りした axe の検査は走る。`'!axe'` なら axe の検査は全部外れるが、その挙動テストも一緒に外れる
- tag の定義は browser project にしかない。他の project で使うなら、その project の `test.tags` へ足す
- story の a11y は `addon-a11y` が全 story へ一律に当てるので、tag の対象外である
- 相乗りの assert を後から降ろすと決めたら、共通の setup を helper へ切り出して、操作の再現の重複を避ける
- tag で絞った実行でも、verbose reporter は外れたテストを 1 行ずつ並べる。`--hide-skipped-tests` で止める ([Vitest docs「hideSkippedTests」][])
- helper は tag をテストの文脈の `task.tags` から読む。`describe` から継承した tag も入る (2026-09-29 に Vitest 5.0.1 で実測)。グローバルから読まない理由は `docs/guides/testing/annotations.md`「helper にテストの文脈を渡す理由」

### story で出た違反を抑制する

グローバルに無効化しない。抑制は出た story の `parameters.a11y` に置き、次の 3 つをコメントに書く。理由は「抑制を出た story に置く理由」にある。

- なぜそのルールがそこで出るのか
- 本体をどう扱うか (上流の issue の番号、または起票先)
- 抑制を外せる条件

粒度は 2 つあり、要素で外せるならそちらを選ぶ。ルールごと切ると、その story ではその規則が 1 つも働かなくなる。

| 粒度   | 書き方                                                                            | 使う場面                                                 |
| ------ | --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| ルール | `parameters: { a11y: { config: { rules: [{ id: "<rule>", enabled: false }] } } }` | その story のどの要素でも、同じ理由で出る                |
| 要素   | `parameters: { a11y: { context: { exclude: ["<selector>"] } } }`                  | 特定の要素だけが判定できず、同じ規則を他の要素では見たい |

- 書き方の出典は [Storybook docs「Accessibility testing」][] の Individual rules と Excluded elements
- ルールで外す実例は `src/components/ui/combobox.stories.tsx` の `aria-hidden-focus`

### story の `incomplete` を確かめる

- story の `incomplete` は合否に入らず、CI にも出ない (ADR-0028)。`color-contrast` が背景を決められなかった要素は、緑のまま測られていない
- Storybook の UI (`mise run storybook`) で story を開き、a11y パネルの Incomplete を見る。[Storybook docs「Accessibility testing」][] は Incomplete を "highlights areas that you should confirm manually because they could not be checked automatically" と書く
- ツールバーのテーマ (`@storybook/addon-themes`) を light と dark の両方へ切り替えて見る。パネルが見るのは選んでいるテーマで描いた結果だけである
- UI と CI では描き方が違う。UI は `layout: "padded"` の余白の上に描き、vitest 経由の story は余白なしで描く (`docs/guides/storybook.md`「story の余白を decorator で足さない理由」)。余白が無いことで出る `incomplete` (グリフが行ボックスからはみ出す部品の `color-contrast`) は、UI のパネルには出ない。UI では背景が決まるので、比が足りなければ Violations に出る
- 見るのは、部品や story を足したときと、要素の重なり・擬似要素・行の高さを変えたとき。どれも `color-contrast` が背景を決められなくなる原因になる

### story が CI でだけ赤になったら

- 書体は実行環境が持つ。折り返す位置が変わると矩形の重なり先も変わり、片方の環境でだけ `color-contrast` の背景が決まることがある
- `incomplete` は合否に入らないので (ADR-0028)、赤はその環境の描画で比を測り、閾値に届かなかった観測である。手元で緑なのは、手元では背景が決まらず測れていないからである。配色か、折り返して枠の外へ出る書き方を直す

### ブラウザテストの `incomplete` を読む

- `expectNoA11yViolations` (`src/test/a11y/a11y.ts`) は `incomplete` を合否に入れず、warning の注釈で残す (ADR-0028)
- 手元では `vp run a11y:incomplete` で読み、PR では該当テストの行に warning の注釈が付く。読み方は `docs/guides/testing/annotations.md`「注釈を読む」、位置の決まり方は `docs/guides/testing/annotations.md`「注釈の位置を読む」
- 注釈の位置は `expectNoA11yViolations` を呼んだテストの行で、どの要素がなぜ判定できなかったかは本文で見る。本文の形は `src/test/a11y/a11y-message.ts` の `describeA11yIncomplete`

### axe を上げたとき

- axe が担当するルールと SC の数 (上の「axe の緑が意味しないこと」) を数え直す

### 読み上げの通知を書く

通知の経路は ADR-0026 と ADR-0027 が決める。文言は次のように書く。

- 操作の完了の文言には対象名を載せる (「『対象』を削除しました」)。同時に走る操作の完了が並んだとき、どれが終わったのかを区別できる
- 開始の文言には対象名を載せない (「削除しています」)。開始は押した直後に出るので対象は分かっており、載せると 1 回の操作で対象名を 2 度読ませる (ADR-0026)
- 対象名は切り詰めない。切り詰めた名前は先頭が同じ対象を区別できず、全文を読む手段も無くなる
- 行の状態 (「削除中」「保存中」「更新中」) は、読み順に入る静的テキストとして置く (必要なら `sr-only`)。`role="status"` / `<output>` は付けない。通知は announcer が担い、静的テキストは仮想カーソルで行を読んだときのためにある
- 取得結果の文言は、0 件も件数の形で書き、条件が空なら絞り込みの解除を伝える文言にする
- 取得結果の文言を、空状態の見出しと同じ文字列にしない。テストの `getByText` が live region と見出しの 2 要素に解決する

### ページを足すときに title と見出しを持たせる

遷移の読み上げは title を、遷移の後の focus は `<h1>` を使う (「クライアント遷移を伝える仕組み」)。ページを足したら、ホームを除いて次の 2 つを持たせる。

1. `pages/<path>.server.ts` で `head` を `defineHead` で export し、`{ title: pageTitle(<ページ名>) }` (`src/lib/page-title.ts`) を返す。ページ名は他のページと区別できる名前にする
2. ページの本文に `<h1>` を 1 つ描く。見出しの行 (操作を並べる帯) を持つページは、`PageHeader` (`src/components/parts/page-header.tsx`) の `title` にページ名を渡す

```ts
// pages/<path>.server.ts
export const head = defineHead(() => ({ title: pageTitle("<ページ名>") }));
```

- `head()` を書き忘れたページの title はアプリ名だけになり、遷移の読み上げでホームと区別できない。何も落ちない (「`head()` を持たないページの title」)
- title を文字列で直接書かず、`pageTitle` を通す。`<ページ名> — <アプリ名>` の形 (ADR-0049) とアプリ名の変更が、そのページにだけ届かなくなる
- title のページ名と `<h1>` の文字列を同じにする。ページ名を定数にして、ページと `.server.ts` の両方から読むと、片方だけを書き換えてずれることが無い
- 読み込んだデータで名前が決まるページは、`head()` の 2 つ目の引数 (loader の props) から title を組み、同じ名前を `<h1>` に渡す ([Void docs「Head Management」][] の Page titles and metadata)
- layout に `<h1>` を置かない。遷移のたびに、focus がページの見出しでなく layout の `<h1>` へ移る
- `<h1>` が無いページへ遷移すると focus は `<body>` に落ち、`focusPageHeading` の `console.warn` が出るだけで何も落ちない (ADR-0049)
- ページを足したとき、見出しか title を変えたときは、VoiceOver でそのページへの遷移と戻るを聞き、見出しと title の読み上げが聞こえることを確かめる。自動テストは聞こえ方を見られない (ADR-0049)

### accessible name を与える

名前が要るかと与え方は、[WCAG 2.2 SC 4.1.2][] と、[APG「Providing Accessible Names and Descriptions」][] の Accessible Name Guidance by Role に従う。APG は規格を満たす作り方を示す informative な資料で、要件ではない ([APG「Introduction」][] の APG is Not a Normative Standard)。迷ったら与える側に倒し、与えない判断をしたら理由を実装の近くに残す。この節には、このリポジトリの部品で踏みやすい落とし穴だけを書く。

- 2026-10-06 に読んだ `@base-ui/react` 1.8.0 の `utils/resolveAriaLabelledBy.js` では、Select と Combobox の trigger は、Base UI の Field.Label があればそれを、無ければ Select.Label か Combobox.Label を `aria-labelledby` で指していた。このリポジトリの `FieldLabel` は素の `<label>`、`SelectLabel` と `ComboboxLabel` は GroupLabel なので、どれも指されない。trigger を見える label で名付けるときは、label に id を付けて trigger の `aria-labelledby` で指す (`src/components/parts/form-fields.tsx` の `FormSelectField`)
- 2026-10-06 に読んだ `@base-ui/react` 1.8.0 では、Checkbox と Radio は、既定 (`nativeButton` が false) では根が `span` で、隠れた input に `<label htmlFor>` を結ぶか、`<label>` で包むと、その label の id を根の `aria-labelledby` に写していた。写すのはクライアントの layout effect の中だったので (`internals/labelable-provider/useAriaLabelledBy.js`)、サーバーが返す HTML の時点では根に名前が無かった。サーバーの HTML から名前を持たせるときは、label に id を付けて根の `aria-labelledby` で指す (`FormCheckboxField`)
- 入力欄を popup の中に置くと、Combobox の trigger は combobox になる (`combobox/trigger/ComboboxTrigger.js` の `inputInsidePopup`)。このリポジトリの `ComboboxTrigger` は既定で `aria-label="候補を開く"` を持つので、この形では欄の名前を `aria-label` か `aria-labelledby` で渡す。popup の中の `ComboboxInput` は既定 (`showTrigger`) で名前を渡せない trigger を内に持ち、それも combobox になるので、`showTrigger={false}` にする。`aria-labelledby` は `aria-label` より先に名前に使われる ([accname 1.2][] の 2B LabelledBy と 2D AriaLabel)
- 2026-10-06 に読んだ `@base-ui/react` 1.8.0 では、Select と Combobox の listbox (Combobox の `grid` では grid) は、Select.Label や Combobox.Label を置いても名前を持たなかった (`select/list/SelectList.js`、`combobox/list/ComboboxList.js`)。listbox には欄の名前を付ける。[APG「Providing Accessible Names and Descriptions」][] の表の listbox と grid の行は名前を Required とし、APG の [Select-Only Combobox の例][APG「Select-Only Combobox Example」] は listbox に欄のラベルを `aria-labelledby` で指し、[Editable Combobox With List Autocomplete の例][APG「Editable Combobox With List Autocomplete Example」] は listbox に `aria-label` で名前 ("States") を付ける。このリポジトリの `SelectContent` と `ComboboxList` は名前の属性を型で必須にする (空文字までは止めない。`SelectContent` は受けた名前を listbox へ渡し、`FormSelectField` は見える label を `aria-labelledby` で指す)。2026-10-10 時点 (axe-core 4.14.0) の記録では、axe は combobox の popup の listbox を名前の検査から外し (`no-naming-method-matches`)、grid を名前が必須のロールとして扱っていなかった (`accessibleNameRequired: false`) ので、story の axe では名前の欠けを検出できなかった
- registry の `Spinner` は `role="status"` と `aria-label="Loading"` だけを持ち、中身の文字を持たない。`aria-hidden` にして見た目だけに使い、状態の読み上げを持たせない (操作は ADR-0026、遷移は ADR-0057)
- `status` に、中身と同じ文言の名前を付けない。[APG「Providing Accessible Names and Descriptions」][] の表の status の行は "Some screen readers announce the name of a status element before announcing the content of the status element." と書く
- 名前の文字を、inline でない子要素 (flex や grid の item、block、inline-block) へ分けない。2026-10-06 に Playwright 1.63.0 の Chromium 153.0.8010.12 で、button に `<span>Ab</span><span>cd</span>` を置くと、子が inline なら名前は `Abcd`、親が flex か grid、または子が block か inline-block なら `Ab cd` だった。子の境界で空白を入れるかは仕様で決まっていない ([accname 1.2][] の 2F の注記、[w3c/accname#225][])
- 略記と全文を出し分けるときは、可視の側を `aria-hidden` にし、全文を 1 つの `sr-only` に置く
- 名前に関わる要素を部品へ切り出すときは、切り出す前後で `getByRole(<role>, { name })` が同じ要素を返すことを確かめる。名前は表示の形 (上の空白) でも変わり、見た目では気付けない

### Combobox の popup に名前を与える

`ComboboxContent` (Base UI の `Combobox.Popup`) に名前を渡すかは、`ComboboxInput` を置く場所で決まる。Base UI 1.8.0 は popup の role を、入力欄が popup の中にあれば `dialog`、外にあれば `presentation` にする (`@base-ui/react` の `combobox/popup/ComboboxPopup.js`)。

| `ComboboxInput` の置き場所 | `ComboboxContent` の `aria-label`                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ComboboxContent` の中     | 渡す。dialog の popup は名前を持つ ([APG「Combobox Pattern」][] が dialog の popup に当てる [APG「Dialog (Modal) Pattern」][] の Roles, States, and Properties)。[Base UI docs「Combobox」][] の Input inside popup のデモも popup に `aria-label` を渡す |
| `ComboboxContent` の外     | 渡さない。`presentation` は名前を持てない role で ([WAI-ARIA 1.2][] §5.2.8.6)、渡すと違反になる。名前は入力欄の側に `aria-label` か label で与える ([Base UI docs「Combobox」][] の Usage guidelines)                                                     |

- 名前の過不足は story の axe が見る (中の構成は `aria-dialog-name`、外の構成は `aria-prohibited-attr`)。popup は開くまで描かれないので、popup を開く play を書かないと働かない
- `ComboboxContent` の型が名前を必須にしない乖離は、台帳 `docs/registry-deviations.md` の、`ComboboxContent` の props でアクセシブル名を受ける行にある

### リストの構造を組む

- `ItemGroup` で項目を並べるときは `ItemGroup render={<ul />}` にし、子を `Item render={<li />}` と `ItemSeparator render={<li />}` で組む。既定の div のままだと、`ItemGroup` は `role="list"` を持つのに `Item` が `listitem` にならず、空のリストとして読まれる ([shadcn-ui/ui#11532][]、2026-10-02 時点で open)。`render` を通す乖離は台帳 `docs/registry-deviations.md` の item.tsx の行にある
- `role="list"` と `role="listitem"` を足して組まない。`jsx-a11y/prefer-tag-over-role` が部品に渡した `role` も止める (2026-10-02、oxlint 1.85.0)。ネイティブのタグを選ぶ理由は「`ItemGroup` をネイティブのリストで組む理由」にある

### メニューの項目をグループに分ける

- 項目をどの Group に置くかは `docs/guides/registry.md`「項目を Group の中に置く」に従う。項目を分けるときはグループを分け、グループの間に `DropdownMenuSeparator` を置く ([APG「Menu and Menubar Pattern」][] の Roles, States, and Properties)
- グループに見出しを置くときは、`DropdownMenuLabel` を `DropdownMenuGroup` の中に置く。`DropdownMenuLabel` は Base UI の `Menu.GroupLabel` で、親のグループの名前になる ([Base UI docs「Menu」][] の Group labels)
- 見出しはグループごとに要否を決め、すべてのグループには求めない ([shadcn docs「Dropdown Menu」][] の Usage は 2 グループのうち 1 つ目にだけ置く)。理由は「メニューのグループの見出しを強制しない理由」にある
- メニュー全体を包む単一の `DropdownMenuGroup` に、トリガーの名前を繰り返す `DropdownMenuLabel` を置かない。menu は開いたトリガーを `aria-labelledby` で指して名前を持つ ([APG「Menu and Menubar Pattern」][]) ので、同じ名前を重ねても区別が増えない
- トリガーの名前が中身を言わないとき (「Open」の下に表示の切り替えが並ぶなど) は、単一のグループにも中身を言う見出しを置いてよい ([shadcn の `dropdown-menu-checkboxes.tsx`][] は「Appearance」を置く)

### 色以外の手がかりを併せる

- 色だけで情報を伝えない。色で伝える状態や区別は、アイコンか文字でも見えるようにする ([WCAG 2.2 SC 1.4.1][])。対象は情報の伝達、操作の指示、応答の促し、要素の区別である
- アイコンで補ったときは、支援技術にも同じ情報を届ける。アイコンだけが伝えるなら、アイコンを `aria-hidden` にして隣に `sr-only` の文字を置く ([WCAG 2.2 SC 1.1.1][])
- axe は SC 1.4.1 を本文中のリンク (`link-in-text-block`) でしか見ない (「axe の緑が意味しないこと」)。色だけに頼っていないかは人が見る

### ナビゲーションを組む

- サイトやページの中を移動するリンクのまとまりは `<nav>` で包む ([APG「Landmark Regions」][] の Navigation)。`role="navigation"` で代えると、`role` の属性より意味を持つタグを求める `jsx-a11y/prefer-tag-over-role` ([Oxlint docs「jsx-a11y/prefer-tag-over-role」][]) に止められる (2026-10-05 に oxlint 1.85.0 で観測)
- 1 ページに `<nav>` が複数あるときは、それぞれに区別できる名前を与える。見出しがあれば `aria-labelledby` で指し、無ければ `aria-label` を渡す。名前に「ナビゲーション」を含めない。ロールと重ねて読まれる。同じリンクの組を 2 か所に置くときは同じ名前にする ([APG「Landmark Regions」][] の Step 3: Label areas と Navigation)
- 現在のページを指す項目に `aria-current="page"` を付ける。1 つのまとまりの中で current にするのは 1 つだけにする ([WAI-ARIA 1.2][] の `aria-current`)
- 現在地の印は Void の `Link` が付ける。今のページを指す `Link` (`Link` を包む `ButtonLink` も) に `aria-current="page"` と `data-void-active` を付ける。比べ方と、印を手で付ける形は [Void docs「Pages Routing」の Active links][] にある (手で渡した値が計算した値に勝つ)。2026-12-01 に Void 1.12.2 の dev の `/login` で、`/login` を指す `Link` と `ButtonLink` は SSR の HTML と hydration 後の DOM の両方で `aria-current="page"` を持ち、`/login?x=1` と `/login/` を指す `Link` は持たなかった
- query だけが違うリンク (絞り込みのタブなど) を 1 つのまとまりに並べると、今の URL によっては 2 つ以上のリンクに印が付く。そのときは、印を外すリンクの `Link` に、今の URL に応じて `aria-current` と `data-void-active` を渡し、印を 1 つにする。外すときは 2 つとも `undefined` を渡し、印を残すリンクには 2 つの属性を渡さない (条件つきの spread にする)。`Link` は手で渡した props を計算した値のあとに広げるので (Void 1.12.2 の `@void/react` の `runtime/link.tsx`)、値が `undefined` でも渡せば印は消える。docs は外す値を書いていない。2026-12-01 に react-dom 19.3.1 の `renderToStaticMarkup` (server の描画) で、計算した値のあとに広げて `<a>` を描くと、`undefined` では 2 つとも消え、`false` では `aria-current="false"` と `data-void-active="false"` になり、`data-void-active` の属性が残った。client での描き直しは測っていない

### ダイアログの閉じる手段を残す

- `DialogContent` / `SheetContent` の X ボタン (`showCloseButton`) を消すときは、閉じるボタンを tab 順の中に置く。手段は `DialogClose` / `SheetClose` で描くキャンセルのボタンか、`DialogFooter` の `showCloseButton` である ([APG「Dialog (Modal) Pattern」][] の Keyboard Interaction の注記 "It is strongly recommended that the tab sequence of all dialogs include a visible element with role `button` that closes the dialog, such as a close icon or cancel button.")
- tab 順に閉じるボタンが無いと、キーボードで閉じる手段が Escape だけになる

## 出典

本文の出典の名前がリンクになっている。名前と URL の対応は、この節のソースにあるリンクの定義が持つ。Vitest は 5.0.1、Void docs は v1.4.0 に固定した版を指す。WAI-ARIA 1.2、WCAG 2.2、APG の引用は 2026-10-05 に、APG「Providing Accessible Names and Descriptions」と「Introduction」と combobox の 2 つの例、accname 1.2 の引用は 2026-10-06 に、Storybook docs「Accessibility testing」の引用は 2026-10-08 に、Oxlint docs「jsx-a11y/prefer-tag-over-role」は 2026-11-23 に、生成元の oxlint 1.94.0 のルールのソース ([oxlint 1.94.0 の `prefer_tag_over_role.rs`][] の DOCUMENTATION) と照らした。

[shadcn docs「Item」]: https://ui.shadcn.com/docs/components/base/item
[shadcn-ui/ui#11532]: https://github.com/shadcn-ui/ui/issues/11532
[shadcn-ui/ui#12085]: https://github.com/shadcn-ui/ui/pull/12085
[APG「Menu and Menubar Pattern」]: https://www.w3.org/WAI/ARIA/apg/patterns/menubar/
[Base UI docs「Menu」]: https://base-ui.com/react/components/menu
[APG「Combobox Pattern」]: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
[APG「Dialog (Modal) Pattern」]: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
[Base UI docs「Combobox」]: https://base-ui.com/react/components/combobox
[shadcn docs「Dropdown Menu」]: https://ui.shadcn.com/docs/components/base/dropdown-menu
[shadcn の `dropdown-menu-checkboxes.tsx`]: https://github.com/shadcn-ui/ui/blob/shadcn@4.21.0/apps/v4/examples/base/dropdown-menu-checkboxes.tsx
[Storybook docs「Accessibility testing」]: https://storybook.js.org/docs/writing-tests/accessibility-testing
[axe-core の `README.md`]: https://github.com/dequelabs/axe-core/blob/v4.14.0/README.md
[dequelabs/axe-core#5359]: https://github.com/dequelabs/axe-core/pull/5359
[WCAG 2.2「contrast ratio」]: https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
[Vitest docs「Test Tags」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/guide/test-tags.md
[Vitest docs「tags」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/config/tags.md
[Vitest docs「strictTags」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/config/stricttags.md
[Void docs「Pages Routing」の Active links]: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/guide/pages-routing/overview.md#active-links
[Void docs「Head Management」]: https://github.com/voidzero-dev/void/blob/v1.12.0/docs/guide/pages-routing/head.md
[WAI-ARIA 1.2]: https://www.w3.org/TR/wai-aria-1.2/
[Vitest docs「hideSkippedTests」]: https://github.com/vitest-dev/vitest/blob/v5.0.1/docs/config/hideskippedtests.md
[APG「Landmark Regions」]: https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/
[WCAG 2.2 SC 1.1.1]: https://www.w3.org/TR/WCAG22/#non-text-content
[WCAG 2.2 SC 1.4.1]: https://www.w3.org/TR/WCAG22/#use-of-color
[APG「Providing Accessible Names and Descriptions」]: https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/
[accname 1.2]: https://www.w3.org/TR/accname-1.2/
[w3c/accname#225]: https://github.com/w3c/accname/issues/225
[WCAG 2.2 SC 4.1.2]: https://www.w3.org/TR/WCAG22/#name-role-value
[APG「Introduction」]: https://www.w3.org/WAI/ARIA/apg/about/introduction/
[APG「Select-Only Combobox Example」]: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/
[APG「Editable Combobox With List Autocomplete Example」]: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/
[Oxlint docs「jsx-a11y/prefer-tag-over-role」]: https://oxc.rs/docs/guide/usage/linter/rules/jsx_a11y/prefer-tag-over-role.html
[oxlint 1.94.0 の `prefer_tag_over_role.rs`]: https://github.com/oxc-project/oxc/blob/229b69bf10a9c876f84287123fdf9d5e0747c96b/crates/oxc_linter/src/rules/jsx_a11y/prefer_tag_over_role.rs#L25-L50
[axe-core docs「API」]: https://github.com/dequelabs/axe-core/blob/v4.14.1/doc/API.md#options-parameter
