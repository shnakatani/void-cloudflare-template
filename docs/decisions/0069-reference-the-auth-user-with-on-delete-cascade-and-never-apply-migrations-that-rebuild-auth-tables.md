# ADR-0069: アプリの table は auth の user へ ON DELETE CASCADE の外部キーで張り、auth の table を作り直す migration は当てない

- Status: Accepted
- Date: 2026-12-02
- 関連: ADR-0052 (migration を `void db generate` で生成する)、ADR-0053 (Void が管理する Better Auth)、ADR-0054 (query を Miniflare の D1 で試す)、ADR-0065 (所有は query の `userId` で判定する)

## Context

アプリの table の行は、auth の user の id を列に持つ。外部キーの張り方について、公式と上流は次のように書く。

| 出典                                                                                                     | 内容                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Void docs「Authentication」の Querying Authentication Tables (Void 1.12.2)                               | アプリの table から `@auth-schema` の `userTable.id` へ `.references(() => userTable.id, { onDelete: 'cascade' })` で張る例を示す                                                                                                                                                                                   |
| Better Auth の `packages/core/src/db/type.ts`                                                            | 参照の `onDelete` の既定は `cascade`。Void が生成する auth の migration でも、`account` と `session` は `user` へ `ON DELETE cascade` で張られる                                                                                                                                                                    |
| Cloudflare docs「Define foreign keys」                                                                   | D1 は外部キーを常に検査し、migration の中で `PRAGMA foreign_keys` を変えられない。`PRAGMA defer_foreign_keys = on` は `ON DELETE CASCADE` を止めないので、親の table を作り直すと子の行が消えうる                                                                                                                   |
| drizzle-kit 0.31.11 と drizzle-orm の issue (`drizzle-team/drizzle-orm#3065`・`#4089`・`#4938`・`#5782`) | SQLite で列を変えると、table を作り直す migration (`PRAGMA foreign_keys=OFF`、新しい table への写し、`DROP TABLE`、改名) を生成する。D1 では `PRAGMA foreign_keys=OFF` が効かない。4 つの issue は 2026-12-02 時点で open で、`#3065` には drizzle-kit 1.0 への移行で `user` が作り直されて子の行が消えた報告がある |
| Void docs「CLI: database」の `void db migrate` と、Void 1.12.2 の `dist/validate-*.mjs`                  | `DROP TABLE` などを含む migration は、`-- void:allow-destructive` の行が無いと、`void db migrate`・dev・`void deploy` が止める。`void db generate` はこの行を書かない                                                                                                                                               |
| Void 1.12.2 の `dist/deploy-*.mjs`                                                                       | deploy は migration の前に D1 の Time Travel の bookmark を取り、`void db restore --bookmark=<bookmark>` を案内する                                                                                                                                                                                                 |
| `voidzero-dev/void#435`                                                                                  | `user.emailVerified` に既定値を足すと drizzle-kit が `user` を作り直し、D1 で `DROP TABLE user` が全員の session と account を消すので、Void 自身がその変更を見送った                                                                                                                                               |
| Better Auth 1.7.27 の `dist/db/internal-adapter.mjs` と Void 1.12.2 の auth の adapter                   | `deleteUser` は session・account・user を別々の文で消す。Void は `drizzleAdapter` に `transaction` を渡さず、adapter の既定は transaction を張らない                                                                                                                                                                |

2026-12-02 に node:sqlite (SQLite 3.53.4) と Miniflare の D1 で、user の行が 2 つとアプリの行が 3 つある DB の `user` を、外部キーを検査したまま作り直した。結果は 2 つの環境で同じだった (Miniflare の D1 の失敗は internal error で返った)。

| アプリの table の `onDelete` | drizzle-kit の作り直しの形                                 | `defer_foreign_keys` を足した形 |
| ---------------------------- | ---------------------------------------------------------- | ------------------------------- |
| `cascade`                    | 成功し、アプリの行が 0 件になった                          | 同じ                            |
| `no action` / `restrict`     | `FOREIGN KEY constraint failed` で失敗し、ロールバックした | 失敗した                        |
| 張らない                     | 成功し、アプリの行は残った                                 | 同じ                            |
| `set null`                   | 成功し、アプリの行の user の id がすべて NULL になった     | 同じ                            |

どの形でも、`user` を作り直すと `account` と `session` は CASCADE で消える。`account` は password の hash を持つので、全員がログインできなくなる。

## Decision

**アプリの table から auth の user を指す列は、`@auth-schema` の `userTable.id` へ `onDelete: "cascade"` で外部キーを張る (Void の docs の形)。auth の table を作り直す migration (auth の table の `DROP TABLE` を含む migration) には `-- void:allow-destructive` を足さず、作り直しを生まない schema の変え方に替える。**

- 生成した migration が auth の table の `DROP TABLE` を含んだら、Void が当てる前に止める。止まったら行を足さず、`db/migrations/` を戻して、作り直しにならない変え方を探す (`docs/guides/database.md`「schema を変える」)
- アプリの table どうしの外部キーも、作り直すと子の行が消えることは同じである。アプリの table の `DROP TABLE` に `-- void:allow-destructive` を足すときは、その table を指す子の行が消えないかを、写しの DB で数えてから当てる (Cloudflare docs「Define foreign keys」)

### 検討した選択肢

| 案                                                             | 評価                                                                                                                                                                                                                                                                                                        | 採否     |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `onDelete: "cascade"` で張る                                   | Void の docs の形で、Better Auth の自前の table と同じ振る舞いになる。user を消すとアプリの行も消える。作り直しの migration は Void が止める。止まりを外して当てると、アプリの行も消える。ただしそのときは session と account も消え、全員がログインできなくなる                                            | **採用** |
| `onDelete: "no action"` か `"restrict"` で張る                 | 推奨する公式の記述は見つからない。作り直しの migration は失敗して見える。user の削除は、session と account を消したあとで失敗し、ログインできない user が残る (ソースから導いた。測っていない)。避けるには Better Auth の `beforeDelete` でアプリの行を先に消すことになり、CASCADE を手で書くのと同じになる | 却下     |
| 張らない                                                       | 公式の記述は無い。user を消すと、アプリの行が持ち主の無いまま残り、気付けない。作り直しで session と account が消えるのは同じ                                                                                                                                                                               | 却下     |
| `onDelete: "set null"` で張る                                  | 行を残して持ち主を NULL にする。user の id の列が `NOT NULL` だと書けない。NULL を許すと、所有の判定 (ADR-0065) が持ち主の無い行を扱うことになる                                                                                                                                                            | 却下     |
| 作り直しの migration を手で書き換え、子の table を退避して戻す | CASCADE でも子の行を守れる (`drizzle-team/drizzle-orm#5074` の方式、open)。生成した migration を手で書き換えない規範 (ADR-0052) から外れ、auth の table の子 (session、account) まで写すことになる                                                                                                          | 却下     |

## Consequences

- Better Auth で user を消すと (`deleteUser` を有効にしたとき、`admin()` の `removeUser`)、その user のアプリの行も消える。行を残したい table (監査の記録など) は、張り方をその table で決め直す
- アプリの table に user を指す列を足すときも、同じ形で張る
- D1 は外部キーを常に検査するので、テストでアプリの行を入れる前に user の行を入れる (`src/test/app/d1.ts` の `insertTestUsers`)
- 作り直しの migration を当ててしまったら、deploy が出した bookmark で `void db restore` する (Void docs「CLI: database」)
- 見直す時機: drizzle-kit が D1 で外部キーを保つ作り直しを生成するようになったとき、Void が作り直しを当てる前に子の行の数を確かめるようになったとき

## 出典

- Void docs「Authentication」の Querying Authentication Tables (Void 1.12.2): https://github.com/voidzero-dev/void/blob/v1.12.2/docs/guide/auth.md#querying-authentication-tables
- Void docs「CLI: database」(Void 1.12.2): https://github.com/voidzero-dev/void/blob/v1.12.2/docs/reference/cli/database.md
- Cloudflare docs「Define foreign keys」: https://developers.cloudflare.com/d1/sql-api/foreign-keys/
- SQLite「SQLite Foreign Key Support」: https://www.sqlite.org/foreignkeys.html
- SQLite「ALTER TABLE」の Making Other Kinds Of Table Schema Changes: https://www.sqlite.org/lang_altertable.html#otheralter
- Better Auth の参照の既定: https://github.com/better-auth/better-auth/blob/main/packages/core/src/db/type.ts
- `voidzero-dev/void#435`、`drizzle-team/drizzle-orm#3065`、`#4089`、`#4938`、`#5074`、`#5782`
