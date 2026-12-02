# 認証と認可

ページを守る、`routes/` に書き込みの handler を足す、user を読む、認可を足す、Better Auth の client から送る、auth の設定を変える、preview に secret を渡す手順と、その形にしている理由を持つ。

| 決定                                                                                                                                                       | ADR      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 開発環境のツールチェーンは mise と Vite+ に寄せる                                                                                                          | ADR-0004 |
| mutation は Action 層の `action` prop から `usePageAction` で呼び、二重発火は state だけで塞ぐ                                                             | ADR-0016 |
| tsconfig は実行環境ごとに app・worker・node の 3 つに分け、ルートの tsconfig.json から project references でつなぐ                                         | ADR-0047 |
| Void のページの context に依存する部品は、export された router・navigation・shared の context を通して story とブラウザテストで描く                        | ADR-0048 |
| 描画の失敗は root の layout と区画の error boundary で受け、当たらない URL と server の失敗には静的な 404 と 500 のページを返す                            | ADR-0050 |
| 認証は Void が管理する email とパスワードに限り、ページの保護は global の middleware で行う                                                                | ADR-0053 |
| query は Miniflare の D1 で試し、保護したページの経路は preview を HTTP で叩いて試す                                                                       | ADR-0054 |
| ページの path を route の型で検査させ、定数と URL を組む関数に 1 か所で持って Link・visit・redirect に渡す                                                 | ADR-0059 |
| 別の origin からの書き込みは Void の判定に任せ、routes/ の書き込みの handler は user を読んでから書く                                                      | ADR-0060 |
| 認可は、行の所有を query の関数の `userId` の条件で、それ以外の条件を loader・action と routes/ の handler の先頭で判定し、global の middleware に載せない | ADR-0065 |

## how-to

### 保護する path を足す

1. `src/features/auth/access.ts` の `PROTECTED_PATHS` に、そのページの path の定数を import して足す。文字列を直に書くと、ページを動かして定数だけを直したときに、動かした先が黙って守られなくなる (ADR-0059)。下位の path (`/x/1`) も守られる。`/` だけは `/` そのものに限る
2. `scripts/checks/runtime/auth-redirect.ts` の `EXPECTATIONS` に、その path が未ログインで `/login` へ送られる行を足す。書き込みの要求の 401 の行は path ごとに足さない。middleware は守る path の `GET`・`HEAD`・`OPTIONS` 以外を path によらず 401 で止め、その分岐は action の無い `POST /` の行が見る (`EXPECTATIONS` の docstring)
3. その path がページなら、`scripts/checks/runtime/security-headers.ts` の `CHECKED_RESPONSES` に `signedIn: true` の行を足す。足さないと、そのページの HTML に CSP で止まる script があっても落ちない (`docs/guides/security-headers.md`「CSP の下で script を足す」)
4. `vp build` のあと `vp run verify:auth-redirect` と `vp run verify:security-headers` で確かめる

- どちらの一覧にも無い path は、未ログインでも開く。足し忘れても何も落ちないので、`auth-redirect.ts` の `EXPECTATIONS` の行で守る (ADR-0053)
- 守るページは prerender しない。`.md` のページと loader の無い island のページは自動で prerender されるので、守る path の下に置かない (ADR-0053、[Void docs「Edge Prerendering」][])
- ログイン済みなら開く意味の無い path (ログインと登録の画面) は `GUEST_ONLY_PATHS` に足す。ログイン済みの要求は `/` へ送られる
- middleware が送るのは画面を開く要求 (`GET`・`HEAD`) だけで、`OPTIONS` (CORS の preflight を含む) は通し、それ以外の method の未ログインの要求は 401 で止める (ADR-0053、「action の要求を redirect しない理由」)。守るページの loader と action も `requireAuth(c)` で user を読む
- redirect の行き先は、path の定数か URL を組む関数の値をそのまま `c.redirect` に渡し、`new URL()` で包まない。typedRoutes が行き先を検査する (ADR-0059、「redirect の行き先に残る query」)

### `routes/` に書き込みの handler を足す

`routes/` の handler には、page の action のような origin の判定が掛からない。Void が別の origin からの書き込みの要求で session の cookie を捨てるので、user を読んで書く handler だけが守られる (ADR-0060、「別の origin からの書き込みが止まる仕組み」)。足す handler の形で守り方を選ぶ。

| handler の形                                                      | 守り方                                                                                                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`・`PUT`・`PATCH`・`DELETE` で、ログインした user の行を書く | 書く前に `requireAuth(c)` で user を読み、その user で絞って書く。別の origin からの要求は user が無く、401 で止まる                                                        |
| Void の session でない cookie を読む                              | Void が捨てるのは session の cookie だけである。handler に origin の判定を足す。Void の docs は Hono の `csrf()` を例に挙げる ([Void docs「Authentication」][] の Behavior) |
| `GET` で書く                                                      | 作らない。書き込みは `POST` などで受ける。`GET` は cookie を捨てる判定を通らず、別の origin から session のまま走る                                                         |
| 別の origin の frontend から呼ばせる                              | その origin を `auth.ts` の `trustedOrigins` に足す (「auth の設定を変える」)。足さないと、その frontend の書き込みはログインしていない要求になる                           |

- handler の path が `PROTECTED_PATHS` の下にあれば、未ログインの `POST` などの要求は middleware が 401 で止める。一覧に無い path では handler に届くので、user を読む判定は handler の `requireAuth(c)` が持つ
- 別の origin の frontend が資格情報つきで呼ぶと、ブラウザは simple request でない要求の前に CORS の preflight (`OPTIONS`) を送る。preflight には Hono の `cors` を答えさせる。`cors` は global の middleware (`middleware/NN.cors.ts`) か、route の handler に置く。route に置くなら、`export const OPTIONS` と、呼ばせる method (`POST` など) の handler の両方に渡す。2026-11-03 時点 (hono 4.13.14) の記録では、`OPTIONS` の応答は `cors` が 204 で終え、本来の要求の応答には `cors` が `Access-Control-Allow-Origin` を付けていた。この記録の挙動では、片方が欠けると preflight か本来の応答の CORS check が失敗する。2026-11-03 時点 (Void 1.4.0) の記録では、method を export しない route は、default export がすべての method を受けていた。守る path でも middleware は `OPTIONS` を止めない (ADR-0053)
- 2026-11-02 時点 (Void 1.4.0) の記録では、`Origin` も `Sec-Fetch-Site` も `Referer` も無い要求は、ブラウザの外の client として扱われ、session の cookie を持てば user が読めた。ブラウザの外の client から呼ばせない API でも、user を読む判定は外さない

### 全ページで user を読む

- 画面では `const { user } = useShared<AppShared>().auth;` で読む。`user` は `SharedUser` (`id`・`email`・`name`) か `null` である。型引数は省けない。`CloudContextVariables` の augmentation (`middleware/01.auth.ts`) は worker の program にだけあり、省くと app の program で `.auth` が `unknown` になる (ADR-0047)
- server (`pages/*.server.ts` など) では `void/auth` で読む。守る path の loader と action は `requireAuth(c)` で読み、未ログインでも開く path は `getUser()` で読んで `null` を分岐する ([Void docs「Authentication」][] の Server Usage)。`requireAuth(c)` は user が無ければ 401 を throw するので、middleware の守りを抜けた要求 (一覧に無い path) も、loader と action の中で止まる
- 画面に出す項目を足すときは、`src/features/auth/shared.ts` の `SharedUser` と、`middleware/01.auth.ts` の詰め替えの両方に足す。`Date` の項目はそのまま入れてよい。shared data の `Date` は browser でも `Date` のまま届く ([Void docs「Loaders」][])
- story とブラウザテストでは、`VoidRouterProvider` に `shared` を渡す。2026-11-02 時点 (Void 1.4.0) の記録では、渡さないと `useShared()` が throw していた (ADR-0048)
- `shared` を入れるのは middleware だけで、middleware を通らずに描かれたページでは `pages/layout.tsx` が描画の先頭で throw し、受ける境界が無い (ADR-0053)。middleware の外で描かれるページ (prerender するページ) を足すときは、layout の読み方を先に直す

### 認可を足す

認可は、行の所有と、それ以外の条件 (ロール、user の状態) の 2 つの層で判定する (ADR-0065)。

1. 所有は query の関数が判定する。query の関数は `db` と `userId` を引数で受け、読み出し・更新・削除の `where` を `userId` に絞る (`docs/guides/database.md`「query を書く」)。loader と action は `requireAuth(c).id` を渡す。別の user の行は存在しない行と同じに扱われるので、loader も存在しない行と同じに返す (`docs/guides/data-loading.md`「loader で読めなかったものを返す」)
2. ロールが要るなら、ルートの `auth.ts` の `defineAuth` に Better Auth の `admin()` plugin を足す ([Better Auth docs「Admin」][] の `defaultRole`・`adminRoles`)。auth の table が変わるので、`docs/guides/database.md`「auth の設定を変える」の手順で migration を生成する。`requireAuth(c)` が返す `AuthUser` に `role` が入る ([Void docs「Auth API」][] の `AuthUser`)
3. ロールの判定は、`src/features/auth/` に user を受けて boolean を返す純粋関数で書き、単体テストを付ける。`role` はコンマ区切りの文字列なので、分割して比べる ([Better Auth docs「Admin」][])
4. page の loader・action と `routes/` の handler の先頭で、`requireAuth(c)` で読んだ user をその関数に渡す。外れたときの返し方は次の表

| 場所                 | 判定が外れたとき                                                                                                                                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| page の loader       | 権限が無いことを表す値を返し、ページがその説明を描く。ページを開く要求 (GET と HEAD) の status は `c.status(403)` にする (`docs/guides/data-loading.md`「loader で読めなかったものを返す」の GET と HEAD の条件と同じ)。URL が指す対象の存在を隠すなら `return c.notFound()` (ADR-0050) |
| page の action       | `throw new HTTPException(403, { message })`。`usePageAction` の `run` が toast に出す (ADR-0016)                                                                                                                                                                                        |
| `routes/` の handler | `throw new HTTPException(403, { message })`                                                                                                                                                                                                                                             |

- loader で `HTTPException(403)` を throw しない。ページ自身の props で権限が無いことを説明できない。出るのは近い `_error` で、合う `_error` が無ければ例外の応答がそのまま返る ([Void docs「Not Found & Errors」][] の HTTP exceptions)。2026-11-23 時点 (Void 1.11.0) の記録では、`_error` の無いこのテンプレートでは `text/plain` の 403 になっていた (ADR-0065)
- global の middleware にロールの判定を載せない。path のサブツリーをまるごと 1 つのロールに閉じるときだけ、`src/features/auth/access.ts` の区分を足して redirect し、それでも loader・action・handler の先頭の判定は外さない (ADR-0065)
- 画面の出し分けに使うなら、`SharedUser` と `middleware/01.auth.ts` の詰め替えに `role` を足す (「全ページで user を読む」)。出し分けは見せ方であって判定ではない
- 所有は query のテストで、別の user の `userId` を渡して行が返らないことを確かめる (「テストで D1 を使う」)。経路 (loader・action・handler が判定を呼ぶこと) は、build した成果物を preview で叩いて確かめる (ADR-0054)。loader で `userId` を渡し間違えても、型検査も lint も気付かない

### Better Auth の client から送る

ログイン・登録・ログアウトは page の action を通さず、画面から `void/client` の `auth` を呼ぶ (ADR-0053)。`usePageAction` と `usePageActionForm` は page の action のための口なので使わない。form は次の形で組む (`pages/login.tsx`)。

```tsx
const router = useRouter();
const form = useAppForm({
  defaultValues: { … },
  validators: { onSubmit: schema },
  onSubmit: async ({ value, formApi }) => {
    const input = v.parse(schema, value);
    if (await requestAuth(formApi, () => auth.signIn.email(input))) {
      await visitInAction(router, HOME_PATH);
    }
  },
});
// …
<ActionForm submitAction={() => submitClearingServerFieldErrors(form)} noValidate>
```

- Better Auth の client は `src/features/auth/request-auth.ts` の `requestAuth` で呼ぶ。`error` を欄か toast に出し、reject も toast に出して `false` を返す。reject を投げ直すと、Action の reject が error boundary へ届き、画面ごと差し替わる (ADR-0016)
- 欄に写す Better Auth の error の code は `src/features/auth/auth-error.ts` の表が持つ。表に無い code は `console.warn` を残して toast に出す。新しい code を欄に出したいときは表に行を足す
- `ActionForm` の `submitAction` には `submitClearingServerFieldErrors(form)` を渡す。2026-11-02 時点 (`@tanstack/form-core` 1.33.5) の記録では、`form.handleSubmit()` を直に渡すと、server のエラーを置いた欄の `errorMap.onSubmit` が submit の検証で消えず、form が二度と送れなかった (`src/lib/server-field-errors.ts` の docstring)
- form でない操作 (ログアウトのボタン) は、`ActionButton` の `action` の中で client を呼び、reject と `error` を toast に出す (`src/features/auth/logout-button.tsx`)
- 成功したあとの遷移は `src/lib/visit-in-action.ts` の `visitInAction(router, path)` で待つ。`resolveOn: "data"` を渡し、visit の reject を Action の reject にせず、`console.error` に残して行き先の文書を開く。`router.visit` を Action の中で直に await しない。`resolveOn` が無いとボタンが pending のまま止まり、reject は error boundary の外の部品 (header のログアウトのボタン) で画面を白くする (「Action の中で遷移を待つ理由」)

### auth の設定を変える

Better Auth の設定は、ルートの `auth.ts` で `defineAuth(({ defaults }) => ({ ...defaults, … }))` と書いて変える。Void は deep merge しないので、`emailAndPassword` を変えるときも `...defaults.emailAndPassword` を広げる ([Void docs「Authentication」][] の Customization)。変えたら `docs/guides/database.md`「auth の設定を変える」の手順で migration を生成する。

2026-11-02 時点 (better-auth 1.7.14) の記録では、画面の側に合わせる箇所がある設定と、それぞれが変える振る舞いは次のとおりだった (`api/routes/sign-up.mjs` と `sign-in.mjs`、[Better Auth docs「Email & Password」][])。

| 設定                                     | 変わる振る舞い                                                                                          | 画面の側で直すもの                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `minPasswordLength`・`maxPasswordLength` | server がパスワードを判定する長さ                                                                       | `src/features/auth/credentials.ts` の `PASSWORD_MIN_LENGTH`・`PASSWORD_MAX_LENGTH`。食い違うと、client の検証を通った値が server で `PASSWORD_TOO_SHORT`・`PASSWORD_TOO_LONG` になる |
| `autoSignIn: false`                      | 登録の成功で session を作らず、`token: null` を返す。登録済みの email にも、同じ形の成功を返す          | 登録の画面の遷移と文言。いまの `pages/signup.tsx` は成功で `/` へ遷移し、middleware が黙って `/login` へ戻す。`auth-error.ts` の `USER_ALREADY_EXISTS` の行には当たらなくなる        |
| `requireEmailVerification: true`         | `autoSignIn: false` と同じに加え、確認していないユーザーのログインが 403 の `EMAIL_NOT_VERIFIED` になる | 上の行と同じものと、`auth-error.ts` への `EMAIL_NOT_VERIFIED` の行。確認メールを送る関数も要る (「確認メールとパスワードの再設定を足す」)                                            |

### 確認メールとパスワードの再設定を足す

2026-11-02 時点 (Void 1.4.0) の記録では、Void の docs に手順は無かった。Better Auth の設定を `auth.ts` に足す ([Better Auth docs「Email & Password」][] の Email Verification と Request Password Reset)。次の形は Void の docs の Customization と Better Auth の docs から組んだもので、動かして確かめていない。

```ts
export default defineAuth(({ defaults }) => ({
  ...defaults,
  emailAndPassword: {
    ...defaults.emailAndPassword,
    requireEmailVerification: true,
    sendResetPassword,
  },
  emailVerification: { sendVerificationEmail },
}));
```

- メールは `void/email` の `sendEmail` で送る。dev では送らず、dev server の inbox に捕まる ([Void docs「Sending Email」][])
- 送る関数は `src/` に置いて `auth.ts` から import する。Void の binding の推論はルートの `auth.ts` を走査しないので、`auth.ts` だけが `void/email` を import すると、メールの binding が推論されない可能性がある (Void 1.4.0 の `plugin-inference.ts` から読んだ推論)
- 足したら「auth の設定を変える」の表に従って画面を直し、migration を生成する

### preview に secret を渡す

`vp preview` と `vp run verify` の成果物の検査には `BETTER_AUTH_SECRET` が要り、dev には要らない ([Void docs「Authentication」][] の Behavior)。2026-11-02 時点 (Void 1.4.0) の記録では、無いと preview は要求ごとに 500 を返し、dev は固定の値で動いていた。

```bash
printf '\nBETTER_AUTH_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
```

- secret はルートの `.env` に足す。`env.ts` には宣言しない (ADR-0004)。2026-11-03 時点 (Void 1.5.0) の記録では、`vp preview` は起動のたびに `.env` を読み、そこにある名前を Worker の secret として渡し、build は値を成果物に写していなかった (`plugin-cloudflare-preview.ts`)。この記録の挙動では、`.env` を書き換えたら preview を起動し直せばよく、build し直さなくてよい。2026-11-03 に、`.env` を外して起動した preview が要求ごとに 500 を返すことを確かめた
- 2026-11-03 時点 (Void 1.5.0) の記録では、渡す名前は `.env` の行から決まり、shell の環境変数だけに置いた secret は preview の Worker に届かなかった
- ルートに `.dev.vars` を置かない ([Void docs「Environment variables」][])。2026-11-02 時点 (Void 1.4.0) の記録では、置くと Void は `void/env supports one local file: .env` で起動を止めていた
- `.env` は ignore 済み。CI は `vp run verify:security-headers` より前の step で、`openssl rand` の値を `.env` に書く (`.github/workflows/ci.yml`)
- secret が `.env` に無いと、`scripts/lib/preview-server.ts` が preview を起動する前に止まる
- deploy では、Void が無ければ作り、次の deploy から使い回す ([Void docs「Authentication」][] の Behavior)

## explanation

### redirect の行き先に残る query

middleware と handler の `c.redirect()` は、渡した location に要求の query を足さない ([Void docs「Redirects」][]: "It sends the location you provide without adding the request query.")。named action の相対の redirect は、action の URL に書いた query (action の名前を除く) を行き先に残す。Void が今のページから足した query は残さない ([Void docs「Rewrites」][] の `c.redirect()`)。ページの query は action の URL に書かない (ADR-0016) ので、行き先は `c.redirect` に渡した値のままになる。2026-12-02 時点 (Void 1.12.2) の記録では、Void が query を足すのは、named action の要求で `/` で始まる path (`//` で始まる値を除く) を渡したときだけで、`URL` の値と絶対 URL はそのまま送っていた (`dist/runtime/routing/index.mjs` の `c.redirect` の上書き)。

2026-12-02 に Void 1.12.2 の dev で、一覧の条件とダイアログを開く query を持つページから送った保存・更新・削除の `Location` は、渡した一覧の URL のままだった。action の URL に query を書き足して送ると、その query が `Location` に残った。

### 別の origin からの書き込みが止まる仕組み

2026-11-02 時点 (Void 1.4.0) の記録では、Void は、別の origin から送られた書き込みの要求を 2 か所で扱っていた。どちらも Void が持つもので、このテンプレートは何も足していない。

| 場所                       | 判定                                                                                                                                                                                                                                                                         | 結果                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| page の action             | `Origin` が要求の origin と違う。`Origin` が無ければ、`Sec-Fetch-Site` が `same-origin` でも `none` でもないか、`Referer` の origin が違う ([Void docs「Actions & Forms」][] の Authentication and origin checks、Void 1.4.0 の `pages/protocol.ts` の `isSameOriginAction`) | 403 で止める                             |
| session を読むすべての要求 | `POST`・`PUT`・`PATCH`・`DELETE` で、`Origin` が要求の origin とも `trustedOrigins` とも違う ([Void docs「Authentication」][] の Behavior、Void 1.4.0 の `runtime/better-auth-shared.ts` の `sessionHeaders`)                                                                | cookie を捨て、user の無い要求として通す |

- cookie を捨てる判定は要求を止めない。`routes/` の handler が守られるのは、user を読み、無ければ止まるからである
- 守る path (`PROTECTED_PATHS`) では、`trustedOrigins` に無い別の origin からの要求は cookie を捨てられて未ログインになり、page の action の判定より先に middleware が 401 で止める。403 ではなく 401 が返る (ADR-0053)
- 2026-11-02 時点 (Void 1.4.0) の記録では、`Origin`・`Sec-Fetch-Site`・`Referer` のどれも無い要求は、どちらの判定もブラウザの外の client として通していた
- ブラウザが別の origin への要求に `Origin` を付けること、session の cookie の `SameSite` が止める範囲、2026-11-02 に `vp preview` で叩いた結果は、ADR-0060 の Context にある

### 認可を global の middleware に載せない理由

認証 (ログインしているか) は要否が path で決まるので、global の middleware が path の区分で判定する (ADR-0053)。認可 (その人に許すか) は要否が loader・action ごとに違う。一律に掛けると、権限が無いことを本人に説明するページまで止まり、path の一覧に足し忘れた経路は public のまま開く。loader・action・handler の先頭で判定すれば、loader は値を返して説明を描きながら status を 403 にでき、action と handler は 403 を返せる。比べた案は ADR-0065 にある。

### action の要求を redirect しない理由

2026-11-03 に Void 1.4.0 の `vp preview` で確かめると、session が切れたまま action を送り、middleware が `/login` へ redirect したとき、Void の client は redirect を辿った先のページを action の結果として受け取った。`usePageAction` の `run` は成功として `onSuccess` を走らせ、書き込んでいないのに完了を読み上げ、ログインのページへ移って入力が消えた。2026-11-23 時点 (Void 1.11.0) の記録では、`submitAction` は、`router.visit` が redirect の行き先の GET で決着すれば `ok: true` を返していた (`packages/void/src/pages/client.ts`)。`requireAuth(c, { throwRedirect })` を action で使っても redirect なので、同じ扱いになる作りだった。

middleware が action の要求に 401 を返すと、Void の client は 401 を throw する ([Void docs「Actions & Forms」][] の Validation Errors、`pages/action-result.ts` の `categorizeActionError`)。`run` は toast でログインし直しを案内し (`src/lib/mutation-error.ts`)、ダイアログと入力は残る。cookie はタブをまたいで効くので、別のタブでログインし直せば、残った入力のまま送り直せる (2026-11-03 に Void 1.4.0 の `vp preview` で確かめた)。

### page の loader に middleware を渡さない理由

Void の docs は、route ごとの middleware を `defineHandler(middleware, handler)` で渡す形を書く ([Void docs「Server Routing」][] の Per-route middleware)。page の loader と action には渡さない。守るページごとに渡すと、渡し忘れたページが開く。global の middleware はすべての要求で page の loader と action の前に走り ([Void docs「Server Routing」][] の Global middleware)、`src/features/auth/access.ts` の `isUnder` が下位の path も守るので、既存の守る path の下に足したページは何も書かずに守られる (ADR-0053)。

### Action の中で遷移を待つ理由

Void の React の遷移は Transition として予約され ([Void docs「Pages Adapters」][] の `useRouter()`)、既定の `await router.visit()` は React が新しいページを commit するまで決着しない ([Void docs「React navigation completion」][])。React は進行中の Transition をまとめる ([React docs「useTransition」][] の Caveats) ので、Action の中で既定の visit を await すると、Action は commit を待ち、commit は Action の終わりを待つ。2026-12-02 に Void 1.12.2 の dev で、ログインの `ActionForm` とログアウトの `ActionButton` のどちらも、6 秒たってもボタンが pending のまま、URL も変わらなかった。`resolveOn: "data"` の visit は遷移先の page data が揃った時点で決着し、Action は commit の前に終われる (同じ docs)。

visit の reject の扱いは、次の案から選んだ。

| 案                                                             | 結果                                                                                                                                                                                                                         | 採否     |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| catch せず、Action の reject として error boundary に任せる    | 境界に届くかは部品の置き場所で決まる。2026-12-02 に Void 1.12.2 の dev で、page data の JSON が読めない応答をログアウトの visit に返すと、header は root の layout の境界の外にあるので、`#app` が空になり画面が白くなった   | 却下     |
| catch して toast に出す                                        | サインインとサインアウトは済んでいるので、「操作に失敗しました」は誤りになる。画面は前のページのまま残る                                                                                                                     | 却下     |
| catch して `console.error` に残し、行き先の文書を開く          | 下の表のとおり、Void 自身も、通信の失敗と 500 では行き先を文書ごと読み込み直す。同じ JSON の応答で、ログインとログアウトのどちらも行き先の文書が開いた (2026-12-02)                                                          | **採用** |
| `pages/` に `_error` を置き、Void の root の失敗の扱いに任せる | Void は境界の plan があるときだけ root に `onUncaughtError` を付ける (`@void/react` 1.12.2 の `runtime/pages-client.mjs`)。`_error` は server の失敗の応答も変えるが、このテンプレートは静的な 500 のページを返す (ADR-0050) | 却下     |

2026-12-02 に Void 1.12.2 の dev で、ログインとログアウトの Action の中の `resolveOn: "data"` の visit を次のように失敗させると、どれも reject しなかった。reject したのは、page data の JSON が読めない応答のとき (上の表) で、`void` 1.12.2 の `dist/pages/client.mjs` を読むと、ページの chunk が読めないときも、`_error` などの境界の plan が無いこのテンプレートでは reject する。

| 起きたこと                               | 測った Action | visit の決着 | 画面                                            |
| ---------------------------------------- | ------------- | ------------ | ----------------------------------------------- |
| 遷移先の page data の fetch が通信エラー | ログイン      | `undefined`  | 遷移先を文書ごと読み込み直した                  |
| 遷移先の loader が 500                   | ログアウト    | `undefined`  | 遷移先を文書ごと読み込み直した                  |
| 決着の前に、別の `Link` の遷移を始めた   | ログアウト    | `undefined`  | エラーの表示も unhandled rejection も出なかった |

## 出典

本文の出典の名前がリンクになっている。名前と URL の対応は、この節のソースにあるリンクの定義が持つ。Void docs はリンクごとに版 (v1.4.0、v1.11.0、v1.12.2) を固定して指す。「Loaders」「Edge Prerendering」「Not Found & Errors」「Environment variables」は v1.11.0 に、「Redirects」「Rewrites」は v1.12.2 に固定した。そのうち「Edge Prerendering」「Not Found & Errors」「Environment variables」は、2026-11-24 に原文と照らした。Better Auth docs は 2026-11-02 に読んだ。

[Void docs「Authentication」]: https://github.com/voidzero-dev/void/blob/v1.4.0/docs/guide/auth.md
[Void docs「Sending Email」]: https://github.com/voidzero-dev/void/blob/v1.4.0/docs/guide/email/sending.md
[Void docs「Loaders」]: https://github.com/voidzero-dev/void/blob/v1.11.0/docs/guide/pages-routing/loaders.md
[Void docs「Redirects」]: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/guide/edge/redirects.md
[Void docs「Rewrites」]: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/reference/api/rewrites.md
[Void docs「Server Routing」]: https://github.com/voidzero-dev/void/blob/v1.4.0/docs/guide/server-routing.md
[Void docs「Edge Prerendering」]: https://github.com/voidzero-dev/void/blob/v1.11.0/docs/guide/edge/prerendering.md
[Void docs「Not Found & Errors」]: https://github.com/voidzero-dev/void/blob/v1.11.0/docs/guide/pages-routing/errors.md#http-exceptions
[Void docs「Environment variables」]: https://github.com/voidzero-dev/void/blob/v1.11.0/docs/guide/env-vars.md
[Void docs「Pages Adapters」]: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/reference/api/pages.md
[Void docs「React navigation completion」]: https://github.com/voidzero-dev/void/blob/v1.12.2/docs/reference/api/pages.md
[Void docs「Actions & Forms」]: https://github.com/voidzero-dev/void/blob/v1.4.0/docs/guide/pages-routing/actions-and-forms.md
[Better Auth docs「Email & Password」]: https://www.better-auth.com/docs/authentication/email-password
[Better Auth docs「Admin」]: https://www.better-auth.com/docs/plugins/admin
[Void docs「Auth API」]: https://github.com/voidzero-dev/void/blob/v1.4.0/docs/reference/api/auth.md
[React docs「useTransition」]: https://react.dev/reference/react/useTransition
