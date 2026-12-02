# ADR-0069: アプリの table の行の持ち主の列は auth の user へ ON DELETE CASCADE の外部キーで張り、外部キーで指される table を作り直す migration は当てない

- Status: Accepted
- Date: 2026-12-02
- 関連: ADR-0052 (migration を `void db generate` で生成し、手で書き換えない)、ADR-0053 (Void が管理する Better Auth)、ADR-0054 (query を Miniflare の D1 で試す)、ADR-0065 (所有は query の `userId` で判定する)

## Context

アプリの table の行は、auth の user の id を列に持つ。外部キーの張り方と、親の table を作り直す migration について、公式と上流は次のように書く。

| 出典                                                                                                                                                      | 内容                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Void docs「Authentication」の Querying Authentication Tables (Void 1.12.2)                                                                                | アプリの table から `@auth-schema` の `userTable.id` へ `.references(() => userTable.id, { onDelete: 'cascade' })` で張る例を示す                                                                                                                                                                                                                                                                                                  |
| Better Auth 1.7.27 の `packages/core/src/db/type.ts`                                                                                                      | 参照の `onDelete` の既定は `cascade`。Void が生成する auth の migration でも、`account` と `session` は `user` へ `ON DELETE cascade` で張られる                                                                                                                                                                                                                                                                                   |
| Cloudflare docs「Define foreign keys」                                                                                                                    | D1 は外部キーを検査し、query と migration の中で `PRAGMA foreign_keys` を変えられない。`PRAGMA defer_foreign_keys = on` は `ON DELETE CASCADE` を止めないので、親の table を作り直すと子の行が消えうる。作り直しは写しの DB で試し、子の行の数を確かめるよう書く。CASCADE usage の節は、子の行を消すことが利用者に意図しない影響を与えうると注意する                                                                               |
| SQLite「ALTER TABLE」の Making Other Kinds Of Table Schema Changes                                                                                        | 外部キーを保って作り直す 12 の手順は、transaction の外で `PRAGMA foreign_keys=OFF` にしてから始める                                                                                                                                                                                                                                                                                                                                |
| drizzle-kit 0.31.11 と `drizzle-team/drizzle-orm#3065`・`drizzle-team/drizzle-orm#4089`・`drizzle-team/drizzle-orm#4938`・`drizzle-team/drizzle-orm#5782` | SQLite で列を変えると、table を作り直す migration (`PRAGMA foreign_keys=OFF`、新しい table への写し、`DROP TABLE`、改名) を生成する。D1 では `PRAGMA foreign_keys=OFF` が効かない。4 つの issue は 2026-12-02 時点で open。`drizzle-team/drizzle-orm#3065` には、drizzle-kit 1.0 の beta (1.0.0-beta.22) へ上げたあとの migration で `user` が作り直され、子の行が消えた報告がある                                                 |
| `drizzle-team/drizzle-orm#5619` と、2026-12-02 の Void 1.12.2 の `void db generate`                                                                       | 既存の table に外部キーの列を足すと、drizzle-kit 0.31.11 は `ALTER TABLE … ADD … REFERENCES <table>(<列>)` を生成し、`ON DELETE` の句を落とす (issue は 2026-12-02 時点で open で、`bug/fixed-in-beta` のラベルが付く)。句が落ちた列は Miniflare の D1 で `NO ACTION` になり、user の削除が `FOREIGN KEY constraint failed` で失敗した。snapshot は句を持つので、schema と migration のずれの検査は落ちない                        |
| Void docs「CLI: database」(Void 1.12.2)                                                                                                                   | `void db generate` について "This check does not verify that a migration preserves existing data; review table rebuilds and foreign-key actions carefully." と書く。`DROP TABLE` などを含む migration は、SQL のファイルに `-- void:allow-destructive` の行が無いと、`void db migrate`・dev・`void deploy` が止める (`dist/validate-*.mjs`)。止まったときのエラー文は、この行を足すよう促す。`void db generate` はこの行を書かない |
| Void 1.12.2 の `dist/deploy-*.mjs`                                                                                                                        | deploy は migration の前に D1 の Time Travel の bookmark を取り、`void db restore --bookmark=<bookmark>` を案内する                                                                                                                                                                                                                                                                                                                |
| `voidzero-dev/void#435`                                                                                                                                   | `user.emailVerified` に既定値を足すと drizzle-kit が `user` を作り直し、D1 で `DROP TABLE user` が全員の session と account を消すので、Void 自身がその変更を見送った                                                                                                                                                                                                                                                              |
| Better Auth 1.7.27 の `dist/db/internal-adapter.mjs` と Void 1.12.2 の auth の adapter                                                                    | `deleteUser` は session・account・user を別々の文で消す。Void は `drizzleAdapter` に `transaction` を渡さず、adapter の既定は transaction を張らない                                                                                                                                                                                                                                                                               |

2026-12-02 に node:sqlite (SQLite 3.53.4) と Miniflare の D1 で、user の行が 2 つ、user ごとの session と account の行、アプリの行が 3 つある DB の `user` を、外部キーを検査したまま作り直した。結果は 2 つの環境で同じだった (Miniflare の D1 の失敗は internal error で返った)。

| アプリの table の `onDelete` | drizzle-kit の作り直しの形                                 | `defer_foreign_keys` を足した形 | session と account                            |
| ---------------------------- | ---------------------------------------------------------- | ------------------------------- | --------------------------------------------- |
| `cascade`                    | 成功し、アプリの行が 0 件になった                          | 同じ                            | 消えた                                        |
| `no action` / `restrict`     | `FOREIGN KEY constraint failed` で失敗し、ロールバックした | 失敗した                        | 残った (アプリの行が無いときは成功し、消えた) |
| 張らない                     | 成功し、アプリの行は残った                                 | 同じ                            | 消えた                                        |
| `set null` (NULL を許す列)   | 成功し、アプリの行の user の id がすべて NULL になった     | 同じ                            | 消えた                                        |

`account` は password の hash を持つので、消えると全員がログインできなくなる。

## Decision

**アプリの table で行の持ち主の auth の user を指す列は、`@auth-schema` の `userTable.id` へ `onDelete: "cascade"` で外部キーを張る (Void の docs の形)。ほかの table から外部キーで指される table (auth の `user`、子を持つアプリの table) を作り直す migration には `-- void:allow-destructive` を足さず、当てない。既存の table に外部キーの列を足す migration には、drizzle-kit が落とす `ON DELETE` の句を手で足す。**

- 作り直しへの守りは、どの張り方でも、Void が `DROP TABLE` を含む migration を当てる前に止めることである。`no action` はその後ろにもう 1 段の守りを足すが、user の削除を壊す (下の表)。CASCADE は Better Auth の自前の table と同じ振る舞いにそろう
- 作り直しは `SET NULL` の子の列も NULL にし、`NO ACTION` の子があれば失敗するので、当てない範囲は `ON DELETE` の種類によらず「外部キーで指される table」にする。どの table からも指されない table の作り直しは子の行を巻き込まないので、Void の docs のとおり SQL を読んでから当ててよい
- Cloudflare docs は作り直しを写しの DB で試して子の行の数を確かめるよう書くが、外部キーを検査する DB では `DROP TABLE` が暗黙の `DELETE` で親の行を消し、外部キーの action を起こす (SQLite「SQLite Foreign Key Support」) ので、CASCADE の子の行は作り直すと消える (上の表)。指される table の作り直しは、試しても消えることを確かめるだけになるので、試さずに当てない
- 生成した migration を手で書き換えない規範 (ADR-0052) の例外は、この 2 つの書き足しだけにする。Void が止めた migration に足す `-- void:allow-destructive` の 1 行 (Void の docs が SQL のファイルに足すよう示す。外部キーで指される table の作り直しには足さない) と、外部キーの列を足す `ALTER TABLE` に足す `ON DELETE` の句 (SQL を snapshot に合わせる) である
- `ON DELETE` の句の落ちは、schema と migration のずれの検査 (`db-migrations.test.ts`、deploy) では捕まらない。auth の user を指す外部キーの列ごとに、本物の migration を当てた D1 で、その列に入れた user を消すと schema の `onDelete` のとおりになる (`cascade` なら行が消え、`set null` なら列が NULL になる) ことのテストを置いて見張る。drizzle-kit 0.31.11 は `onDelete` の種類によらず句を落とし、持ち主の列のテストは、あとから足した列の句を確かめない
- 手順は `docs/guides/database.md`「table を作り直す migration を扱う」と「外部キーの列を足す」が持つ

### 検討した選択肢 (行の持ち主の列)

| 案                                                                  | 評価                                                                                                                                                                                                                                                                                                                                        | 採否     |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `onDelete: "cascade"` で張る                                        | Void の docs の形で、Better Auth の自前の table と同じ振る舞いになる。user を消すとアプリの行も消える。作り直しの migration は Void が止める。止まりを外して当てると、アプリの行と session と account が消える                                                                                                                              | **採用** |
| `onDelete: "no action"` か `"restrict"` で張る                      | 推奨する公式の記述は見つからない。アプリの行があれば、作り直しは失敗して見え、session と account も残る。user の削除は、session と account を消したあとで失敗し、ログインできない user が残る (ソースから導いた。測っていない)。避けるには Better Auth の `beforeDelete` でアプリの行を先に消すことになり、CASCADE を手で書くのと同じになる | 却下     |
| 張らない                                                            | 公式の記述は無い。user を消すと、アプリの行が持ち主の無いまま残り、気付けない。作り直しで session と account が消えるのは同じ                                                                                                                                                                                                               | 却下     |
| `onDelete: "set null"` で張る                                       | user の id の列が `NOT NULL` のままだと、user の削除が `NOT NULL constraint failed` で失敗する (2026-12-02、node:sqlite)。NULL を許すと、所有の判定 (ADR-0065) が持ち主の無い行を扱うことになる                                                                                                                                             | 却下     |
| SQLite の 12 の手順で、`PRAGMA foreign_keys=OFF` にしてから作り直す | SQLite 公式の手順。D1 は query と migration の中で `foreign_keys` を変えられない (Cloudflare docs「Define foreign keys」) ので使えない                                                                                                                                                                                                      | 却下     |
| 作り直しの migration を手で書き換え、子の table を退避して戻す      | CASCADE でも子の行を守れる (`drizzle-team/drizzle-orm#5074` の方式、open)。生成した migration を手で書き換えない規範 (ADR-0052) から外れ、auth の table の子 (session、account) まで写すことになる                                                                                                                                          | 却下     |

## Consequences

- Better Auth で user を消すと (`deleteUser` を有効にしたとき、`admin()` の `removeUser`)、その user のアプリの行も消える。持ち主でない user を指す列 (担当者など) と、user を消しても行を残す table (監査の記録など) は、張り方をその列で決める。`no action` と `restrict` は、Better Auth が session と account を消したあとで user の削除を止める (上の「検討した選択肢 (行の持ち主の列)」の `no action` の行と同じ経路)。CASCADE は、その user を消したときに、ほかの user が持ち主の行も消す (Cloudflare docs「Define foreign keys」の CASCADE usage)
- 持ち主の列は table を作るときに張る。既存の table に足すときも同じ形で張り、その列に入れた user を消すと行も消えるテストを置く。行のある table に足す外部キーの列は、SQLite が NOT NULL を拒む (SQLite「ALTER TABLE」の ADD COLUMN) ので NULL を許す形になり、既存の行は列が NULL のまま残る。その行は `userId` で絞る query (ADR-0065) からどの user にも返らず、user を消しても消えない。上の `set null` の行が却下した、持ち主の無い行と同じ状態で、持ち主を入れるまで続く。持ち主は、Void の docs が deploy 先の D1 に SQL を打つ手段として示す `void db execute --remote` で `UPDATE` を打って入れる (`docs/guides/database.md`「外部キーの列を足す」)
- D1 は外部キーを検査するので、テストでアプリの行を入れる前に user の行を入れる (`docs/guides/database.md`「テストで D1 を使う」)
- Better Auth・Void・drizzle-kit を上げて `user` の作り直しが出たら、上げることを見送り、Void の issue に報告する。migration を戻しても、deploy と `db-migrations.test.ts` が schema と migration のずれで止める
- 作り直しの migration を当ててしまったら、deploy が出した bookmark で戻す (`docs/guides/deployment.md`「schema を変えて出す」)
- 見直す時機: drizzle-kit が D1 で外部キーを保つ作り直しを生成するようになったとき、`ALTER TABLE … ADD` に `ON DELETE` の句を出すようになったとき (`drizzle-team/drizzle-orm#5619`)、Void が作り直しを当てる前に子の行の数を確かめるようになったとき

## 出典

- Void docs「Authentication」の Querying Authentication Tables (Void 1.12.2): https://github.com/voidzero-dev/void/blob/v1.12.2/docs/guide/auth.md#querying-authentication-tables
- Void docs「CLI: database」(Void 1.12.2): https://github.com/voidzero-dev/void/blob/v1.12.2/docs/reference/cli/database.md
- Cloudflare docs「Define foreign keys」: https://developers.cloudflare.com/d1/sql-api/foreign-keys/
- SQLite「SQLite Foreign Key Support」: https://www.sqlite.org/foreignkeys.html
- SQLite「ALTER TABLE」の Making Other Kinds Of Table Schema Changes: https://www.sqlite.org/lang_altertable.html#otheralter
- SQLite「ALTER TABLE」の ADD COLUMN: https://www.sqlite.org/lang_altertable.html#altertabaddcol
- Better Auth 1.7.27 の参照の既定: https://github.com/better-auth/better-auth/blob/v1.7.27/packages/core/src/db/type.ts
- `voidzero-dev/void#435`、`drizzle-team/drizzle-orm#5619`、`drizzle-team/drizzle-orm#3065`、`drizzle-team/drizzle-orm#4089`、`drizzle-team/drizzle-orm#4938`、`drizzle-team/drizzle-orm#5074`、`drizzle-team/drizzle-orm#5782`
