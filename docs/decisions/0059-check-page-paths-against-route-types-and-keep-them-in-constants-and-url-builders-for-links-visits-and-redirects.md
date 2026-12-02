# ADR-0059: ページの path を route の型で検査させ、定数と URL を組む関数に 1 か所で持って Link・visit・redirect に渡す

- Status: Accepted
- Date: 2026-12-02
- 関連: ADR-0047 (`void/routes` の `paths` を写さない)、ADR-0050 (当たらない URL の静的な 404 のページ)、ADR-0053 (保護する path の一覧と redirect)

## Context

この ADR は、遷移の行き先の path の誤り (綴りの誤り、ページのファイルを動かしたあとの古い path) をどこで止めるかを決める。

2026-12-02 に Void 1.12.2 で `routing.typedRoutes: true` のもとで確かめると、遷移の行き先を受ける口の型は次のとおりだった。

| 行き先を受ける口                                       | 型                                                                                                                           | 出典                                                                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Link` の `href`                                       | `Href` (route の URL、それに続く query か hash、同じページの query か hash、`http://`・`https://`・`mailto:`・`tel:` の URL) | `void` 1.12.2 の `dist/pages/client.d.mts` の `BaseLinkProps`、生成された `.void/routes.d.ts`              |
| `router.visit`                                         | `RouteUrlInput` (`Href`・`URL`・型の付いた行き先の object `RouteDestination`)                                                | `void` 1.12.2 の `dist/pages/client.d.mts` の `VoidRouter`                                                 |
| middleware と handler (loader・action) の `c.redirect` | `RouteUrlInput`。`URL` は中身を検査しない                                                                                    | `void` 1.12.2 の `dist/index-*.d.mts` の `CloudContext`、Void の docs「Type Safety」の Checked URL strings |
| page の action の URL (`action()`・`useForm()`)        | `ActionUrl`。action を持つページの path と action 名の組だけを許す                                                           | `.void/routes.d.ts` の `PageActionMap` と `ActionUrl`                                                      |

- `routing.typedRoutes` を有効にすると、文字列は route のどれかに当たる必要があり、在らない path は型検査で落ちる。`void init` の雛形は有効にする (Void の docs「Type Safety」の Checked URL strings)。無効のときの型は `string` で、在らない path を書いても型検査は落ちず、押したときに 404 のページになる (ADR-0050)
- 文字列の検査は TypeScript の pattern で、動的な segment の中身は見ない。docs は param を `routeUrl()` で符号化する形を勧める (同じ節)
- `.void/routes.d.ts` は、ページ・`routes/`・WebSocket の route の pattern を `RoutePathMap` に並べ、そのキーの和を `RoutePath` として `void/routes` から export する。`void prepare` と dev server が `pages/` から作り直す
- `void/routes` の `routeUrl(<pattern>, { params, query, hash })` は、`RoutePath` に無い pattern と足りない param を型検査で落とし、param と query を URL に符号化した文字列を返す。2026-11-03 時点 (`void` 1.5.0) の記録では、query の値は `URLSearchParams` で足し、`null` と `undefined` は省いていた (`runtime/route-url.ts`)。Void の docs は、動的な URL を `routeUrl()` で組み、返った文字列を `Link`・`<a>`・`c.redirect()` に渡す形を示す (`node_modules/void/docs/guide/type-safety.md`「Typed URLs and Navigation」、`guide/pages-routing/overview.md`「Typed navigation」)
- 2026-11-03 時点 (`void` 1.5.0) の記録では、`routeUrl()` の実装は、`router.visit` が行き先を文字列に直すのにも使われ、client の bundle にはもとから入っていた (`dist/routes-stub.mjs` と `dist/pages/client.mjs` が同じ chunk `route-url-*.mjs` から import していた)
- リンクだけを描くページが、URL を組む関数のモジュールから path の定数を import すると、そのモジュールが import する検証のスキーマも、そのページの client の chunk に入る。2026-11-02 に `vp build` (Void 1.4.0) の manifest で、そのページの chunk から import で辿る chunk の合計は、定数だけのモジュールから import したとき 78,969 byte、URL を組む関数のモジュールから import したとき 92,659 byte だった

## Decision

**`void.config.ts` の `routing.typedRoutes` を有効にし、`Link`・`router.visit`・`c.redirect` に渡す行き先を route の型で検査させる。ページの path は定数に 1 か所で持ち、定数の値を `satisfies RoutePath` で生成された route の型に当てる。query や param を持つ URL は、その定数を `routeUrl()` に渡して組む関数に 1 か所で持ち、関数は `RouteUrl` を返す。`Link`・`ButtonLink` の `href`、`router.visit`・`startVisit`・`visitInAction`、`c.redirect` にはそれをそのまま渡す。path の文字列を直に書かない。**

- path の定数は `export const <名前> = "<path>" satisfies RoutePath;` と書き、`RoutePath` は `void/routes` から `import type` する。ページを動かすか消すと、`void prepare` のあとの `vp check` が定数の行で TS1360 を出す。`Link` などに渡さず、守る path の一覧や読み込み中の行き先の比較にだけ使う定数は、この型でしか守られない
- path の定数は、URL を組む関数と別のモジュールに置く。定数のモジュールは、ほかの path の定数と型のほかを import しない。URL を組む関数と守る path の一覧は、その定数を import する。認証の画面の path は `src/features/auth/access.ts` の `HOME_PATH`・`LOGIN_PATH`・`SIGNUP_PATH` が持つ
- query を持つ URL は、query の名前と値の組み方を持つ関数で、`routeUrl(<定数>, { query })` を呼んで組み、`RouteUrl` (`void/routes`) を返す。呼び出し側で `?` と `&` を連結せず、`encodeURIComponent` で値を符号化しない。値を持たない query の名前は空の文字列を渡し、URL は `?<名前>=` になる
- `router.visit` にも `routeUrl()` の文字列を渡し、行き先の object (`RouteDestination`) は渡さない。`Link` の `href` は文字列しか受けないので、`Link` と `router.visit` に同じ値を渡せる形にそろえる。遷移を包む関数 (`startVisit`・`visitInAction`) は行き先を `Href` で受ける
- `requireAuth(c, { throwRedirect })` の `throwRedirect` は `string` を受け、typedRoutes が検査しない (Void 1.12.2 の `dist/index-*.d.mts`)。path の定数を渡し、行き先は定数の `satisfies RoutePath` で守る
- `c.redirect` にも定数か関数の値をそのまま渡し、`new URL()` で包まない。Void の docs「Type Safety」の `c.redirect` の形で、typedRoutes が行き先を検査する。`URL` の値は検査されない。named action の要求の相対の redirect は、action の URL に書いた query を行き先に残す。ページの query は action の URL に書かない (ADR-0016) ので、行き先は渡した値のままになる (`docs/guides/auth.md`「redirect の行き先に残る query」)
- 汎用の部品と `src/lib/` のテストと story で行き先を渡すときも、テンプレートに在る、サンプルでない path (`/`・`/login`・`/signup`) を使う。サンプルの path を使うと、サンプルを消したときに型検査で落ちる。docs が route に無い URL に示す `as Href` は、lint の `typescript/consistent-type-assertions` が止める

### 検討した選択肢

| 案                                                                                                                      | 評価                                                                                                                                                                                                                                                             | 採否     |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `routing.typedRoutes` を有効にし、定数を `satisfies RoutePath` で当て、query と param を持つ URL は `routeUrl()` で組む | 在らない path を定数の 1 か所の型検査で落とす。URL の符号化を Void の docs が示す関数に任せる。`routeUrl()` は client の bundle にもとから入っていた (Context)。値を持たない query は `?<名前>=` の形になる                                                      | **採用** |
| 定数を `satisfies RoutePath` で当て、query は手で連結する                                                               | 在らない path は同じく落ちる。符号化を自前で持ち続け、Void の docs が示す組み方から外れる                                                                                                                                                                        | 却下     |
| 定数を置かず、呼び出しごとに `routeUrl("<pattern>")` を書く                                                             | 呼び出しごとに型検査が効く。守る path の一覧と、読み込み中の行き先の `pathname` との比較には文字列の定数が要り、同じ path の字面が定数と呼び出しに分かれる                                                                                                       | 却下     |
| `router.visit` に行き先の object (`RouteDestination`) を渡す                                                            | `router.visit` では型検査が効く。`Link` の `href` は文字列しか受けないので、同じ行き先を口によって 2 つの形で組むことになる                                                                                                                                      | 却下     |
| 定数を型に当てずに持つ                                                                                                  | `Link` などへ渡す箇所は `routing.typedRoutes` が見るが、守る path の一覧と読み込み中の行き先の比較にだけ使う定数は何も見ない。ページを動かしても、古い path のまま比べ続ける                                                                                     | 却下     |
| path の定数を、URL を組む関数と同じモジュールに置く                                                                     | 置き場所が 1 つで済む。リンクだけを描くページの client の chunk に、URL を組む関数が import する検証のスキーマが入る (Context の実測)                                                                                                                            | 却下     |
| `c.redirect` に定数か `routeUrl()` の値をそのまま渡す (Void の docs「Type Safety」が示す形)                             | typedRoutes が行き先を検査する。named action の要求では action の URL に書いた query が行き先に残るが、ページの query は action の URL に書かない (ADR-0016)。2026-12-02 に Void 1.12.2 の dev で、保存・更新・削除の `Location` は渡した一覧の URL のままだった | **採用** |
| `c.redirect` に `new URL(<値>, c.req.url)` の絶対 URL を渡す                                                            | action の URL に query を書いても行き先は変わらない。`URL` の値は typedRoutes が検査しないので、`new URL()` に直に書いた path は型検査を通る。Void の docs の形から外れる                                                                                        | 却下     |
| `routing.typedRoutes` を有効にせず、定数と `routeUrl()` だけで守る                                                      | 定数を通さずに `href` に直に書いた文字列は型検査を通り、押すまで 404 に気付けない。直に書いていないかをレビューで見ることになる                                                                                                                                  | 却下     |
| `routing.typedRoutes` を有効にし、定数を置かずに文字列を直に書く                                                        | 在らない path は型検査で落ちる。ただし同じ path の字面が呼び出しごとに散り、ページを動かすと全部を書き直す。守る path の一覧と読み込み中の行き先の比較にも、同じ字面を別に書く                                                                                   | 却下     |

## Consequences

- route の型検査は `.void/routes.d.ts` が新しいときだけ効く。`vp install` の `postinstall` (`void prepare`) と dev server が作り直す。ページを動かしたあとに dev server も `void prepare` も走らせずに `vp check` を打つと、古い route の型で通った (2026-11-03、Void 1.5.0。`pages/` にページを 1 枚足して `vp check` を打っても `.void/routes.d.ts` にその path は増えず、`vp exec void prepare` のあとに増えた)
- 値を持たない query の名前は、URL に `?<名前>=` で載る。loader は値の有無ではなく名前の有無で読む
- page の action の URL は `ActionUrl` が型で検査するので、この決定の対象にしない
- 汎用の部品のテストは、テンプレートに在る path に頼る。認証の画面かホームを消すか動かしたら、そのテストの行き先も直す

## 出典

この ADR が `node_modules/void/docs/` のパスで挙げた Void の docs は、書いた時点に同梱されていた版を読んだ (Context の表と Decision は v1.12.2。行に版を書いたものはその版。版の無い行は、その行を書いた commit の `package.json` の `void` の版を読んだ。commit は `git blame -w -M` で引く (同じファイルの中で動いた行も、書いた commit まで辿る))。固定した版は `https://github.com/voidzero-dev/void/tree/v<版>/docs` の下の同じパスにある。同梱の `node_modules/void/docs/` は今入っている Void の版のもので、読んだ版と同じ内容とは限らない。

- `void` 1.12.2 の `dist/pages/client.d.mts` (`BaseLinkProps`・`VoidRouter`)、`dist/index-*.d.mts` (`CloudContext` の `redirect`)、生成された `.void/routes.d.ts` (`RoutePathMap`・`RoutePath`・`RouteUrl`・`Href`・`RouteUrlInput`・`PageActionMap`・`ActionUrl`)。`void` 1.5.0 の `dist/routes-stub.mjs`
- Void の docs「Type Safety」の Typed URLs and Navigation: `node_modules/void/docs/guide/type-safety.md`
- Void の docs「Type Safety」の Checked URL strings、Void 1.12.2: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/guide/type-safety.md
- Void の docs「Types」の `void/routes`: `node_modules/void/docs/reference/api/types.md`
- Void v1.5.0 の release notes: https://github.com/voidzero-dev/void/releases/tag/v1.5.0
- voidzero-dev/void#640 (`routeUrl()`)、voidzero-dev/void#646 (型の付いた行き先の object)、voidzero-dev/void#662 (`routing.typedRoutes`)
