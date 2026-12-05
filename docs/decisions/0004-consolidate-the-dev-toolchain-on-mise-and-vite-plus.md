# ADR-0004: 開発環境のツールチェーンは mise と Vite+ に寄せる

- Status: Accepted
- Date: 2026-12-03
- 関連: ADR-0005 (依存更新の待機)

## Context

クローンした開発者ごとに Node.js とパッケージマネージャのバージョンが違うと、`vp install` の解決結果と型検査の結果が手元ごとに割れる。
バージョンの宣言と、その宣言を実際に効かせる仕組みの両方が要る。

フロントエンドのツールは、bundler と linter と formatter と test runner を個別に選ぶと、それぞれの版と設定の整合を自分で持つことになる。

## Decision

### 採用するツール

| ツール | 役割                                                                                                                    | 宣言する場所                                                                           |
| ------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| mise   | Node.js と pnpm 以外のツール、開発の道具が読む環境変数、dev server と Storybook の port                                 | `.mise.toml` の `[tools]` と `[env]` と `[daemons.*]` と `[tasks.*]`                   |
| Vite+  | Node.js と pnpm の解決、dev server / build / lint / format / test / パッケージ操作の統一 CLI (`vp`)、タスク (Vite Task) | `package.json` と `pnpm-workspace.yaml` の `catalog:`、`vite.config.ts` の `run.tasks` |
| pnpm   | パッケージマネージャ                                                                                                    | `package.json` の `packageManager`                                                     |

クローン後の手順は `mise trust && mise install` と `vp install` の 2 段で閉じる。
起動は `mise run serve`、検証は `vp run verify` を入口にする。

### タスクは Vite Task に置き、worktree の port は mise のタスクが渡す

タスクは `vite.config.ts` の `run.tasks` に置く。Vite Task のタスクは worktree を知らず、`serve` と `storybook` は既定の port で起動する。
worktree ごとの port は、`.mise.toml` の同名のタスク (`[tasks.serve]`、`[tasks.storybook]`) が `vp run serve --port $SERVE_PORT` のように引数で足す。

- コマンドは `vite.config.ts` だけが持つ。CI は mise を入れずに、手元と同じタスクを `vp run` で走らせられる
- mise の値は、`mise exec` で打ったコマンド、mise のタスク、mise を activate したシェルに届く (mise v2026.9.18 の docs/environments/index.md の冒頭: "mise supplies them to commands run with `mise exec`, tasks, and activated interactive shells.")。Vite Task のタスクには、mise の環境を読んだシェルか `mise x --` か `mise run` から打ったときに届く
- daemons の port の変数が届く先として、mise v2026.10.3 の docs/daemons.md「Port environment variables」が挙げるのは `mise env`、`mise x`、daemon の環境で、mise のタスクは挙げていない ("These variables are available through `mise env`, `mise x`, and the daemon's mise environment.")。2026-10-14 に mise 2026.10.3 で、`mise run serve` と `mise run storybook` のタスクには届いた。届かないときは、mise のタスクの `${SERVE_PORT:?…}` が `vp run` を呼ばずに止める
- port は引数で渡すので、hook の無いシェルからも `mise run serve` で worktree の port に起動する。`vp run` はタスク名の後ろの引数をコマンドに渡す (Vite+ の `docs/guide/run.md`「Additional Arguments」)。2026-10-14 に mise 2026.10.3、vite-plus 1.1.0 で、hook の無いシェルから打った `mise run serve` と `mise run storybook` が、vite と storybook の引数に `--port 3465` と `--port 6471` を付けて、その port で起動した
- mise の値を読むタスクは、値が届いていなければ止まる形にする。黙って既定の port で動くと、worktree ごとに分けた port が混ざる。`vite.config.ts` のタスクは、どれも mise の値を読まない
- `vp run serve` と `vp run storybook` を直に打つと、worktree の中でも既定の port (3000 / 6006) で起動する。使用中なら、次の port へずれずに止まる (「dev server と Storybook の port は mise の daemons の自動 port で worktree ごとに決める」)。代償として、この port は primary の checkout の daemons の `base` と同じなので、primary で起動していなければ、linked worktree のサーバーが primary の URL に応答する (2026-10-14 に vite-plus 1.1.0 で、`vp run serve` が 3000 で起動した)。README と AGENTS.md の入口は、worktree でも `mise run` を案内する
- mise のタスクに `interactive = true` を置き、stdin をつなぐ。端末が要るタスクの設定は mise v2026.10.3 の docs/tasks/running-tasks.md「Interactive input」にある。Vite のキーボードのショートカットに要る。2026-10-14 に tty のある端末で、`mise run serve` の下で `h` が効いた
  - 2026-10-14 に mise 2026.10.3 で擬似端末の下で実測すると、`interactive` が無くても stdin がつながることがあったが、docs に無い振る舞いで、`[env]` に伏せる値 (`redact = true` など) が 1 つでもあるとつながらなかった
  - docs が書く interactive の排他の lock は、別のプロセスの `mise run` を止めなかった (同日に mise 2026.10.3 で、前面の `mise run serve` と `mise run storybook`、`serve` の daemon と前面の `mise run storybook` が、それぞれ同時に起動した)。1 つの `mise run` の中では一方が待ち続けるので (mise v2026.10.3 の docs/tasks/task-configuration.md「interactive」: "while an interactive task is running, all other tasks (both interactive and non-interactive) are blocked"。同日に `mise run serve ::: storybook` は 25 秒たっても storybook の port しか開かなかった)、serve と storybook を `depends` などで束ねず、両方を動かすときは daemons を使う
- 前面の `mise run serve` は、2026-10-14 に mise 2026.10.3、vite-plus 1.1.0 で Ctrl-C で止まった。`mise run serve` と `mise run storybook` を job として起動し、job のプロセスグループに SIGINT を送ると (Ctrl-C と同じ届き方)、5 秒後にはその port を LISTEN するソケットも、テンプレートのプロセスも残っていなかった

- 前面でサーバーを持ち続けられないエージェントのシェルでは、dev server と Storybook を `mise daemons start` で起動する
- 2026-10-14 に mise 2026.10.3、pitchfork 2.30.1、vite-plus 1.1.0 で、前面の起動でも daemon でも、`vite.config.ts` を評価した `vp run` のランナーが dev server の親として常駐し、その上に `mise run` の mise が載っていた。daemon の `serve` のプロセスは pitchfork → `mise run serve` (約 40MB) → `vp run serve` (約 10MB) → ランナーの node (約 200MB) → `vp` の node (約 65MB) → vite の node と並んだ。ランナーは、import が無く tasks を式で組む `vite.config.ts` では約 109MB で、差は `vite.config.ts` が先頭で読み込むモジュール (plugin と `tooling/` の設定) の分 (同日に `sleep` のタスクで測った)

| 案                                                                                                               | 評価                                                                                                                                                                                                                                                                                                                                                                                     | 採否     |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| タスクは `vite.config.ts` に置き、worktree の port は `.mise.toml` のタスクが `vp run` に引数で渡す              | コマンドは `vite.config.ts` だけが持ち、CI と手元が同じタスクを走らせる。hook の無いシェルからも `mise run serve` で worktree の port に起動する。前面の起動と daemon に `mise run` の層が 1 つ載る。`vp run serve` を直に打つと既定の port で起動し、linked worktree では primary の URL に応答しうる                                                                                   | **採用** |
| すべてのタスクを `vite.config.ts` に置き、`serve` と `storybook` が daemons の port を `${SERVE_PORT:?…}` で読む | 入口が `vp run` の 1 つになる。Vite Task のタスクが worktree を知る。hook の無いシェルからは `mise x -- vp run serve` が要り、`vp run serve` だけでは `/bin/sh: SERVE_PORT: …` で止まる                                                                                                                                                                                                  | 却下     |
| mise の値を読むタスクだけ `.mise.toml` に置く                                                                    | hook が無くても `mise run` で値が届く。`serve` と `storybook` を mise のタスクから `vp dev` と `vp exec storybook dev` で起動すれば、config を評価するランナーは常駐しない (親の node は残るが、2026-10-14 に vite-plus 1.1.0 で `vp dev` の側の node は約 65MB だった)。コマンドが `.mise.toml` に移り、`vp run serve` が無くなる。タスクが mise の値を読み始めるたびに置き場所が変わる | 却下     |
| `serve` と `storybook` の command の中で `mise x -- sh -c '…'` を呼び、値を取らせる                              | hook の無いシェルからも `vp run serve` だけで動く (2026-10-14 に mise 2026.10.3 で、daemons の port で起動して 200 を返した)。Vite Task のタスクが mise を呼ぶことになり、JS と npm のスクリプトに閉じた層の外へ依存する。mise の無いホストでは `mise` が見つからず止まる                                                                                                                | 却下     |
| すべてのタスクを `.mise.toml` に置く                                                                             | CI は mise を要さないために、`verify` の各コマンドを workflow へ写して持つ。手元と CI でコマンドが食い違っても検出されない                                                                                                                                                                                                                                                               | 却下     |
| `package.json` の script に置く (Vite+ の `docs/guide/local-cli.md`「Best Practices」が勧める形)                 | global の `vp` が無くても `pnpm run verify` で走る。この利点は、global の `vp` を入れる前提のこのリポジトリには当てはまらない (「built-in と同名の script は `build` だけを置く」)。JSON はコメントを持てず、手順ごとの理由を書けない                                                                                                                                                    | 却下     |

### Vite Task のキャッシュは `run.cache: false` で切る

Vite Task は `vite.config.ts` のタスクを既定でキャッシュする (Vite+ の `docs/guide/cache.md`「When Is Caching Enabled?」)。キャッシュが効くと、マージ前の gate が入力の変わらない 2 回目にリプレイで済まされる。また、キャッシュが効くタスクには 1 回目から、親の環境変数のうち `PATH`・`HOME`・`CI` などの既定の組と `cache.env`・`cache.untrackedEnv` に挙げたもの以外が届かない (同「Environment Variables」)。
`vite.config.ts` の `run.cache` を `false` にし、すべてのタスクのキャッシュを切る。

| 切り方                        | 書き忘れ                                                   | `vp run --cache <task>`                                                                                | 採否     |
| ----------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------- |
| 全体の `run.cache: false`     | 足したタスクも既定でキャッシュしない                       | キャッシュが戻り、2 回目がリプレイになる。親の環境変数も届かなくなる                                   | **採用** |
| タスクごとの `cache: false`   | 足したタスクに書き忘れると、そのタスクだけキャッシュされる | 外れない ("This cannot be overridden by any other cache control flag"、同「When Is Caching Enabled?」) | 却下     |
| 両方を書く                    | 全体の設定が書き忘れを防ぐ                                 | 外れない                                                                                               | 却下     |
| `--no-cache` を打つ側に任せる | 打ち忘れた 2 回目がリプレイになる                          | 該当しない                                                                                             | 却下     |

- 全体の設定を選ぶのは、書き忘れは気づかれないまま起き、`--cache` は打った人が選んで付けるからである。両方を書く案は、`--cache` を付けた打ち方まで止めるために、どのタスクにも同じ行を足すことになる
- 2026-10-14 に vite-plus 1.1.0 で、一時のタスクを 2 回続けて打って確かめた振る舞いは次のとおりである

| 設定と打ち方                                         | 2 回目                              | 親の環境変数 (`FOO=bar`) |
| ---------------------------------------------------- | ----------------------------------- | ------------------------ |
| 全体の `run.cache: false`、`vp run <task>`           | 実際に走る (`⊘ cache disabled`)     | 届く                     |
| 全体の `run.cache: false`、`vp run --cache <task>`   | リプレイ (`◉ cache hit, replaying`) | 届かない                 |
| タスクごとの `cache: false`、`vp run --cache <task>` | 実際に走る                          | 届く                     |

- キャッシュを切ったタスクに親の環境変数がすべて届くことは、2026-10-14 時点の vite-plus 1.1.0 の docs に書かれていなかった。同じ日に読んだ、vite-plus 1.1.0 が pin する vite-task の `plan_task_as_execution_node` は、子の環境を親の環境の全体から作り、キャッシュの設定があるときだけ絞っていた。キャッシュを切ると、`effective_cache_config` がキャッシュの設定を持たせていなかった
- キャッシュを切ったタスクは stdin・stdout・stderr を親から継ぐ (vite-task の `docs/stdio.md`「stdio by Mode」)。各コマンドの前に `$ <command> ⊘ cache disabled` の行が出る

### CI は `verify` の手順を 1 つずつ別の step で打つ

`vite.config.ts` は `verify` の手順を `verify:peers` などのタスクとして `verifySteps` に持ち、`verify` はそれを `vp run <タスク>` の配列で順に打つ。
CI は mise を要さず、同じタスクを同じ順に、1 つずつ別の step で `vp run` する。コマンドは `vite.config.ts` だけが持ち、workflow にはタスクの名前と順序だけが写る。

- GitHub は失敗した step を自動で開き、ログの検索も開いた step だけを対象にする (GitHub Docs「Using workflow run logs」: "Any failed steps are automatically expanded to display the results." と "When you search logs, only expanded steps are included in the results.")。step が 1 つだと、全手順の出力が開いた中から落ちた手順を探すことになる
- Vite+ の docs の CI の例も、コマンドやタスクごとに step を分ける (`docs/guide/ci.md` の `- run: vp check`・`- run: vp test`・`- run: vp build`、`docs/guide/github-actions-cache.md` の `- run: vp run lint`・`- run: vp run build`)
- 代償として、`verifySteps` に手順を足したら workflow にも step を足す。足し忘れても CI は落ちず、その手順が CI で走らないだけになる
- `command` の配列は `&&` でつないだのと同じに順に走り (Vite+ の `docs/config/run.md` の `command`)、Vite Task は command の中の `vp run` を別のタスクとして展開する (Vite+ の `docs/guide/run.md`「Nested `vp run`」)。途中の手順が落ちると後続は走らず、`vp run verify` は非 0 で終わる (2026-10-14 に vite-plus 1.1.0 で、`vp run <タスク>` を 3 つ並べて 2 つ目を exit 3 で落とす一時のタスクを、配列と `&&` の両方で打った。どちらも 3 つ目は走らず、exit code 3 で終わった)
- 手順を `dependsOn` で並べない。`dependsOn` に並べたタスクは、2026-10-14 に vite-plus 1.1.0 で並列で走った (`dependsOn` に並べた 2 つの 2 秒のタスクが 5ms 差で始まった。同時に走る数の上限は Vite+ の `docs/guide/run.md`「Concurrency」にある)。順序を付けるために各手順へ 1 つ前の手順を `dependsOn` させると、CI の step の `vp run verify:build` が前の手順まで走らせ直す
- `pnpm peers check` も `verify` の手順に入れ、別のジョブに分けない。分けると、install を待たずに並列で走る代わりに、`verify` と CI の手順が食い違う。課金はジョブごとに分単位で切り上がる (GitHub Docs「Actions runner pricing」) ので、分けたジョブは 1 分として数えられる
- Vitest の HTML report は、`verify:test` の step が落ちたときだけ上げる。テンプレートから作ったリポジトリが private だと、artifact はプランごとの枠を使う (GitHub Docs「GitHub Actions billing」の「How use of GitHub Actions is measured」: "For **private repositories**, each GitHub account receives a quota of free minutes, artifact storage, and cache storage for use with GitHub-hosted runners, depending on the account's plan.")。`verify:time-zones` の step では上げない。TZ ごとのテストは並列に走り、どれも同じ report を書き直すので、上げても落ちた TZ のものとは限らない
- 依存キャッシュ (setup-vp の `cache: true`) を保存するのは、main への push の run だけにする (`cache-save`)。pull request の run が保存したキャッシュは merge ref に紐づき、"It cannot be restored by the base branch or other pull requests targeting that base branch." (GitHub Docs「Dependency caching reference」の「Restrictions for accessing a cache」)。それでもリポジトリのキャッシュの容量を使い、容量を超えると最後に使われた日の古いキャッシュから消される (同「Usage limits and eviction policy」)。setup-vp の README「Control cache saving」の例と同じ条件である
- 保存しない pull request の run も、キャッシュの復元はする。lockfile を変えた pull request では hash が一致しないが、2026-10-15 に読んだ setup-vp v1.21.2 の `src/cache-restore.ts` は hash を外した prefix を restore key に持っていたので、main の最新のキャッシュを復元する作りだった
- 保存の制御を GitHub Actions の `cache-mode` に移さない。`cache-mode` を書かない `pull_request` の run は保存できる (GitHub Docs「Dependency caching reference」の「Cache access for low-trust workflow triggers」: "The `pull_request` event is not affected.") ので、`cache-save` を外すと、primary key に当たらなかった pull request の run が保存する。2026-10-30 に、同じリポジトリからの pull request の run と Dependabot の pull request の run は、どちらも `Set up job` の log が `Cache mode: write` だった
- `cache-mode` は workflow か job ごとに `read`・`write`・`write-only`・`none` のどれかを書き (GitHub Docs「Workflow syntax for GitHub Actions」の `cache-mode`)、event で値を変える式は書けない。2026-10-30 に job の `cache-mode` へ `${{ github.event_name == 'push' && 'write' || 'read' }}` を書くと、workflow の検証が `Unrecognized named-value: 'github'` と `Unexpected value` で退けた。push と pull_request で値を変えるには、1 つの job を 2 つの job か workflow に割ることになる。割って `cache-save` より増えるのは、setup-vp 以外の cache の step の保存も止めることだけで、pull request の run の cache は merge ref に閉じ、default branch の範囲には書けない (GitHub Docs「Dependency caching reference」の「Cache access for low-trust workflow triggers」) ので、止めて省けるのは容量である

| 案                                                                                                   | 落ちた手順の見え方                                                                                                                | 手順の持ち方                                                                              | 採否     |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------- |
| 手順ごとのタスクを、別の step で `vp run` する                                                       | 落ちた step を GitHub が開き、step の名前で分かる                                                                                 | コマンドは `vite.config.ts` だけが持つ。workflow はタスクの名前と順序を写す               | **採用** |
| `vp run verify` を 1 つの step で打つ                                                                | 全手順の出力が 1 つの step に開く。`vp run -v` なら末尾の要約で落ちたコマンドに `✗` が付く (2026-10-14 に vite-plus 1.1.0 で実測) | `vite.config.ts` だけが持つ                                                               | 却下     |
| コマンドを workflow に直に並べる                                                                     | 採用案と同じ                                                                                                                      | コマンドが `vite.config.ts` と workflow の 2 か所に入り、食い違っても検出されない         | 却下     |
| 1 つの step のまま、手順ごとにログを折り畳む (GitHub Docs「Workflow commands」の `::group::{title}`) | GitHub は失敗した step を開くが、その中の折り畳みを開くかは GitHub Docs に書かれていない                                          | Vite Task は `::group::` を出さない (vite-task 7d69d657 に無い)。各コマンドを包む形が要る | 却下     |

### 値の置き場所を分ける

| 種別                                     | 置き場所                                                                          | 例                    |
| ---------------------------------------- | --------------------------------------------------------------------------------- | --------------------- |
| 環境で変わらない値                       | モジュール定数                                                                    | `src/lib/app-name.ts` |
| アプリが読む server の値                 | `env.ts` に宣言する。ローカルは ignore 済みの `.env`、本番は `void secret put`    | 現時点で該当なし      |
| アプリが読むブラウザの値 (`VITE_*`)      | `env.ts` に宣言する。ローカルは `.env`、本番は build のシェルか schema の default | 現時点で該当なし      |
| Void の auth が読む secret               | `env.ts` に宣言しない。ローカルの preview は `.env`、本番は deploy が作る         | `BETTER_AUTH_SECRET`  |
| 開発の道具 (タスク、スクリプト) が読む値 | `.mise.toml` の `[env]`                                                           | 現時点で該当なし      |

アプリが読む環境変数は Void の形に従い、ルートの `env.ts` に `defineEnv` で宣言して `void/env` の `env` で読む (Void 1.5.0 の docs「Environment variables」)。
宣言すると、Void が型 (`.void/env.d.ts`) を作り、`void env check` と `void secret put` と `void deploy` と Worker の起動のときに値を検証する (Void docs「Environment variables」の Validation and redaction と Production server values)。
`env.ts` に宣言した server の値は Worker の secret にし、`void.config.ts` の `worker.vars` に置かない。production の build が弾く (Void docs「Configuration」の `worker`: "reject any `worker.vars` name declared as a server key in `env.ts`")。

`BETTER_AUTH_SECRET` は `env.ts` に宣言しない。Void の auth が読み、deploy が無ければ作る (Void docs「Authentication」の Behavior: "Void creates `BETTER_AUTH_SECRET` on deploy if it is missing and reuses it on later deploys.")。dev は secret を要らない (同: "Local development needs no secret setup.")。2026-11-03 に読んだ Void 1.5.0 の `cli/deploy-artifact-validation.ts` では、deploy は auth があると、この名前を `secrets.required` に自分で足し、本番に無い名前の検査からも外していた。同じ版の docs も宣言を求めていなかった。

2026-11-03 時点 (Void 1.5.0) の記録では、必須で宣言すると、dev でも `.env` に値が無ければ `void env check` が落ちた。`string().optional()` で宣言すると、同じ日に `void env check` は通った。それでも宣言しないのは、アプリのコードが読まない値を `env.ts` に持つ理由が無いからである。宣言する利点は `void secret put BETTER_AUTH_SECRET` が使えることだけで、同じ記録では、宣言しないとそのコマンドは `secret: BETTER_AUTH_SECRET is not declared in env.ts.` で止まった。このテンプレートは secret を deploy が作る前提で、手で入れ替える手順を持たない。入れ替える運用にするなら、`.optional()` で宣言する。

| 案                                                                        | 評価                                                                                                                       | 採否     |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------- |
| アプリの値を `env.ts` に宣言する                                          | Void の docs の形。型と検証を Void が持ち、deploy が本番の secret の欠けで止まる                                           | **採用** |
| アプリの値を `.mise.toml` の `[env]` に置き、`ImportMetaEnv` で型を付ける | 型と未設定の検出を自前で持つ。mise の値は mise の環境を読んだシェルにしか届かず、CI と本番の Worker へは別に渡すことになる | 却下     |

アプリ名のように環境ごとに値が変わらないものは環境変数にしない。
環境変数にすると、値の定義・宣言・本番への受け渡しが芋づるで要る。

開発の道具が読む値のうち、毎回の解決にコストがかかる値は `[env]` へ置かず、読むタスクの command かスクリプトの中で導出する。`[env]` に置くと、mise が env を解決するたび (シェル hook の下ではディレクトリへ入るたび) にその処理が走る。2026-09-20 に、git のサブプロセスで値を導出する処理をトップレベルの `[env]` に置くと `mise hook-env` は 70ms、`[env]` から外すと 28ms だった。

### dev server と Storybook の port は mise の daemons の自動 port で worktree ごとに決める

`.mise.toml` の `[daemons.serve]` と `[daemons.storybook]` を、同名の mise のタスクを `task = "serve"` で走らせる daemon として宣言し、`port = { auto = true, base = 3000 }` (Storybook は `6006`) を置く (mise v2026.10.3 の docs/daemons.md「Daemons that run a task」: "Use `task` when the long-running command is already defined as a mise task")。pitchfork の proxy は使わないので、`proxy = false` で URL の変数 (`SERVE_URL` など) を出さない (mise v2026.9.18 の docs/daemons.md「Per-daemon proxy settings」)。

- mise は設定を読む時点で port を決め、`SERVE_PORT` と `STORYBOOK_PORT` として出す (同「Ports across git worktrees」「Port environment variables」)。mise のタスクがこの値を渡す (「タスクは Vite Task に置き、worktree の port は mise のタスクが渡す」)。daemon と前面の `mise run serve` が同じタスクを走らせるので、port の引数は 1 か所にしか書かない
- daemon の環境にも同じ変数が入る (同「Port environment variables」)。2026-10-14 に mise 2026.10.3 で、`mise daemons start serve` で起動した dev server が同じ port で応答した
- 常駐は、2026-10-14 に mise 2026.10.3、pitchfork 2.30.1、vite-plus 1.1.0 で `mise daemons stop <name>` で止まった。`mise daemons start` で起動した `serve` と `storybook` に `mise daemons stop` を打つと、exit 0 で終わり、5 秒後にはその port を LISTEN するソケットも、テンプレートのプロセスも残っていなかった (起動中は `serve` が 2 つ、`storybook` が 6 つ)。タスクの `interactive = true` は、tty の無い pitchfork の下でも起動と停止を変えなかった
- pitchfork は `.mise.toml` の `[tools]` に major まで (`2`) で宣言する。mise の daemons の docs は pitchfork を先に入れておく前提で書かれている (mise v2026.10.3 の docs/daemons.md の冒頭)。2026-10-14 に mise 2026.10.3 で宣言を外すと、mise の shim のディレクトリが PATH にあるシェルから打った `mise daemons stop` が `No version is set for shim: pitchfork` で失敗した。同じ日に読んだ mise v2026.10.3 のソースでは、仕組みは次の 2 点だった
  - mise は、設定が pitchfork を宣言していなければ、`start`・`restart`・`register` のときだけ pitchfork を toolset に足し、`stop` では足さなかった (mise v2026.10.3 の `src/cli/daemons.rs` の `install` と、`src/daemons/runtime.rs` の `toolset_resolved`)
  - mise は pitchfork の実体を PATH から探し、見つからないときだけ起動時に記録した実体へ戻っていた (同 `src/daemons/runtime.rs` の `Runtime::from_toolset`)。mise の shim のディレクトリが PATH にあると、`stop` は shim を拾い、shim は版を決める宣言が無いので失敗していた
- `2` の宣言は pitchfork の下限を表せない。2026-10-14 に読んだ mise v2026.10.3 の `start` は、プロジェクトの設定を pitchfork の外部の設定として登録し (`src/daemons/runtime.rs` の `supports_external_config` と `prepare`。pitchfork の CHANGELOG の 2.25.0: "attach external config files to projects")、タスクを走らせる daemon をシェルを通さずに起動していた (`src/daemons/runtime.rs` の `supports_argv_run`: "runs a task, which needs pitchfork 2.28.0 or later"。pitchfork の CHANGELOG の 2.28.0: "accept an argv array for run to start a daemon without a shell")。mise の版の書き方は前方一致だけで、下限を書けない (mise v2026.10.3 の docs/configuration.md)。`2` には手元にある最新の 2.x が選ばれるので、それが 2.28.0 より古いと `start` が失敗する

| 案                                                     | 評価                                                                                                                                                           | 採否     |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `[tools]` に major まで (`pitchfork = "2"`) で宣言する | `mise install` で入り、`stop` も宣言した版を PATH から引く。major を上げるときは宣言を書き換える。手元にある最新の 2.x が 2.28.0 より古いと `start` が失敗する | **採用** |
| 宣言せず、`mise daemons start` が入れるのに任せる      | `start` は動くが、shim のディレクトリが PATH にある環境では `stop` が失敗する                                                                                  | 却下     |
| `[tools]` に `latest` で宣言する                       | `stop` は動く。pitchfork が入っていない環境や `mise upgrade` では、pitchfork の major が上がると、daemons との組み合わせを確かめないまま新しい major が入る    | 却下     |
| `[tools]` に exact で宣言する                          | `stop` は動く。patch の版が出るたびに宣言を書き換える                                                                                                          | 却下     |

git の primary checkout は `base` の `3000` / `6006` を使い、linked worktree はパスから決まる別の値を使う (mise v2026.10.3 の docs/daemons.md「Ports across git worktrees」と「Configure the base port and spacing」)。

- daemons は experimental で、`[settings]` の `experimental = true` が要る (mise v2026.9.18 の docs/daemons.md の冒頭)。このフラグは daemons のほかに、試験中の振る舞いも有効にする (mise v2026.9.18 の settings の `experimental`: "New functionality that I want to test with a smaller subset of users I will often push out under experimental mode even if it's not related to an experimental feature.")
- `min_version` は、`task =` の daemon の起動と停止を確かめた版の `2026.10.3` にし、それより古い mise を設定の読み込みで止める
- mise の docs/daemons.md は、自動の port が bad port を避けるとは書かない (2026-11-23 に v2026.10.3 で確認)。ブラウザは WHATWG Fetch の bad port への接続を拒むが、server は起動するので、使用中かを見るフラグでは気づけない (2026-10-04 に port 3659 で起動した dev server へ、curl は 200 を返し、Playwright 1.63.0 の Chromium は `net::ERR_UNSAFE_PORT` で開けなかった)。`base` を変えるときは、`base` から `base + 511` に bad port が入らない値を選ぶ。`3000`〜`3511` と `6006`〜`6517` には無い (whatwg/fetch の e9460d1、2026-10-06)

| 案                                                      | 評価                                                                                                                                                                         | 採否     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| mise の daemons の自動 port                             | primary checkout で base、worktree ごとに別の port を mise の宣言だけで持て、重なっても port をずらさない。experimental なので `experimental = true` と `min_version` が要る | **採用** |
| worktree の名前のハッシュから自前の script で導出する   | 同じ振る舞いを、primary checkout の判定と bad port の表ごと自前で持つ                                                                                                        | 却下     |
| 割り当てを記録して重なりをなくす (workz、devports など) | ツールが 1 つ増え、worktree を消すたびにそのツールで割り当てを外す操作が要る                                                                                                 | 却下     |

自動 port は別の worktree や別のプロジェクトの port と重なりうる。mise も重なった port をずらさない (mise v2026.9.18 の docs/daemons.md「Port conflicts」)。使用中なら次の port へずらさず終了させる (`serve` は `--strictPort`、`storybook` は `--exact-port`)。
Vite は使用中なら次の空き port へずらし (Vite docs の `server.port`: "if the port is already being used, Vite will automatically try the next available port")、Storybook も、2026-10-04 に storybook@10.6.0 で実測すると、環境変数 `CI` があると尋ねずにずらした。
ずれると、worktree ごとに決まった port を指す側が別のサーバーへつながる。2026-10-09 に vite-plus 1.0.0 で、同じ port での 2 つ目の `vp dev --port 3129 --strictPort` が `Port 3129 is already in use` で終わることを確かめた。

| 案                                                                 | 評価                                                                                                                      | 採否     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------- |
| 使用中なら終了させる (`--strictPort` / `--exact-port`)             | port が worktree で決まる。2 つの worktree が同じ port になったときは後の側が起動しない                                   | **採用** |
| 次の空き port へずらす (Vite の既定、Storybook の `CI` があるとき) | 重なっても両方が起動するが、port が起動した順で決まる。決まった port を指す側が、黙って別の worktree のサーバーへつながる | 却下     |

### `envDir: false` で Vite の `.env` 読み込みを切る

秘密は server 側にしか存在し得ない。Vite 公式は「`VITE_*` variables should _not_ contain sensitive information」と明記しており、client へ出る値は秘密にならない。

秘密の置き場は Void の形に従う。ローカルの値はルートの `.env` に置き (Git に入れない)、本番の server 側の値は `void secret put` で渡す。`.env` 以外の dotenv ファイルを Void は扱わない (Void の docs「Environment variables」の Local development と Production server values、v1.11.0)。

2026-11-03 に読んだ Void 1.5.0 の `plugin-cloudflare-preview.ts` では、Void はルートの `.env` を読み、`vp preview` の起動のたびにそこにある名前を Worker の secret として渡していた。`vp preview` の Worker が secret を受けるのはこの経路だけだった。dev では、`env.ts` に宣言した `VITE_*` の値を Void が `.env` から読んでブラウザへ渡していた (同じ版の `plugin-env-schema.ts` の `applyClientValuesToViteEnv`)。Vite も `.env` を読むと、同じファイルの読み手が 2 つになる。`envDir: false` で Vite の読み込みを切り、`.env` の読み手を Void の 1 つにする。`.env` を置いた人が「Vite が勝手に読む」前提でコードを書くことも防げる。

2026-11-03 に Void 1.5.0 の dev で、`env.ts` に `VITE_PROBE` だけを宣言し、`.env` に `VITE_PROBE` と宣言しない `VITE_UNDECLARED` を置くと、ブラウザの `import.meta.env` には `VITE_PROBE` だけが入った。`envDir: false` のときは Vite が `.env` を読まず、build の `.env` のブラウザの値を消す処理が走らなかった (同 `stripLocalClientEnv` の早期 return)。

`envDir: false` は `vite.config.ts` に 1 つだけ書く。
テストの project は `vite.config.ts` の設定を継承するので (ADR-0037)、ビルドとテストで値が割れない。

環境変数の足し方は `docs/guides/dependencies-and-toolchain.md`「環境変数を足す」にある。

### runtime と package manager の版は `package.json` が持つ

Vite+ は managed mode が既定で、`node` / `npm` / package manager の shim をプロジェクトごとに解決する。
解決順は `.node-version` → `devEngines.runtime` → `engines.node` → `.nvmrc` で、`devEngines.runtime` が上に立つのは、それが開発環境の要求を表すのに対し `engines.node` は利用者向けのサポート範囲だからである (Vite+ の `docs/guide/env.md`)。
package manager の版は `packageManager` が決める。

| 宣言                 | 決めるもの                      | 形                                                                              |
| -------------------- | ------------------------------- | ------------------------------------------------------------------------------- |
| `devEngines.runtime` | 開発時に使う Node.js            | major まで (`24`)                                                               |
| `engines.node`       | 利用者に要求する Node.js の範囲 | `^24.<下限の minor>.0`。下限の決め方は次の段落と比較表、現在値は `package.json` |
| `packageManager`     | pnpm の版                       | exact                                                                           |

Node.js を major までにするのは、Vite+ が `vp create` に予定する形と同じ範囲で、patch の更新に宣言を書き換えずに移れるためである。
major までの宣言は `package.json` を直接書き換えて変え、`vp env pin` は使わない。
`vp env pin` は `devEngines.runtime` に書くが、範囲を渡しても exact の版に解決して書く (Vite+ の `rfcs/dev-engines.md`: "Teams that prefer a range in `devEngines.runtime` edit `package.json` directly; Vite+ reads and preserves ranges, it just does not author them through `vp env pin`.")。`engines.node` は書き換えない。
2026-10-30 に global の Vite+ CLI 1.0.0 で、`24`・`^24`・`24.x`・`^24.0.0`・`>=24 <25`・`~24`・`node@24`・`node@^24` を渡すと、どれも `24.22.2` が書かれた。

| 案 (`devEngines.runtime`)                      | 評価                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 採否     |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| major まで (`24`) を `package.json` に直接書く | Vite+ が `vp create` に予定する形と同じ範囲である (`rfcs/dev-engines.md`「5.1 `vp create` (new projects)」の例は `"version": "^24.0.0"`)。Vite+ は範囲に合う版を選び、宣言を書き換えずに新しい patch へ移れる (2026-10-30、`vp env current` が 24.22.2 を選び、`~/.vite-plus/js_runtime/node/` に 24.19.0 から 24.22.2 までが入っていた)。手元にある範囲内の版を先に使う経路があったので (2026-10-30 に読んだ Vite+ v1.4.0 の `resolve_version_for_project`)、新しい patch に移る時機は手元ごとに違いうる | **採用** |
| `vp env pin` で exact の版を書く               | `vp env pin` の書く形で、手元ごとの patch もそろう (2026-10-30 に読んだ `resolve_version_for_project` は exact の版をそのまま使っていた)。代わりに patch は打ち直すまで上がらず、Node.js のセキュリティリリースも打ち直すまで入らない。Dependabot は `devEngines` を更新しないので (dependabot/dependabot-core#13722、2026-10-30 に open)、打ち直しは手作業になる                                                                                                                                         | 却下     |

`runtimeOnFail` が無ければ、引数なしの `vp update` も宣言を書き換える。`pnpm update` は、pnpm 12.6.0 から `devEngines.runtime` の範囲を解決した版へ動かす (pnpm の v12.6.0 の release notes: "`pnpm update` now moves `devEngines.runtime` and `engines.runtime` version ranges to the resolved Node.js version")。2026-11-24 に pnpm 12.21.0 で、引数なしの `vp update` は `"version": "24"` を `"24.22.3"` にした。`vp update <依存>` と `vp add` / `vp remove` は書き換えなかった (下の実測)。pnpm 12.24.0 の release notes は範囲を exact の版で上書きする不具合の修正 (pnpm/pnpm#18360、例は `>=20 <23`) を挙げるが、`runtimeOnFail` を置かない 2026-12-03 の pnpm 12.25.1 でも、引数なしの `vp update` は `"24"` を `"24.23.0"` にした。`runtimeOnFail: ignore` を置くとこの書き換えは起きない (2026-12-03、pnpm 12.25.1。下の実測)。依存をまとめて上げるときは引数なしの `vp update` を打つ。pnpm docs「pnpm update」は package manager の版も "updated too" と書くが、exact の `packageManager` は動かなかった (2026-11-24、pnpm 12.21.0 の実測)。

| 案 (依存をまとめて上げるときの `devEngines.runtime` の書き換え)          | 評価                                                                                                                                                                                                                           | 採否     |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `runtimeOnFail: ignore` を置き、引数なしの `vp update` を打つ            | Vite+ docs の勧める設定のもとで、2026-12-03 に pnpm 12.25.1 で、引数なしの `vp update` は `devEngines.runtime` を `"24"` のまま残した。置かないと `"24.23.0"` にした (下の実測)                                                | **採用** |
| `vp update '!node'` で打つ                                               | 2026-11-24 に pnpm 12.21.0 で、引数なしの `vp update` と同じ依存の範囲と lockfile になり、`devEngines.runtime` は書き換えなかった。`runtimeOnFail: ignore` のもとでは書き換えが起きないので要らない打ち方で、規範が 1 つ増える | 却下     |
| 引数なしの `vp update` で打ち、書き換えた版を commit の前に major へ戻す | 戻す手間が毎回ある。2026-11-24 に Vite+ 1.7.0 で、`"24.22.3"` でも `"24.20.0"` でも `devEngines.runtime` からその版を選んだので、戻し忘れても Node.js の選び方は壊れなかった。失うのは patch への追従だけである                | 却下     |
| `vp update <依存>` と名前を付けて上げる                                  | 書き換えは起きない。代わりに、上げる依存を 1 つずつ挙げることになる                                                                                                                                                            | 却下     |
| `vp update --no-save` で打つ                                             | `devEngines.runtime` は書き換えない。代わりに依存の宣言の範囲も書き換えず、宣言の範囲が更新のたびに解決した版へ寄る前提 (ADR-0005) から外れる                                                                                  | 却下     |
| `pnpm-workspace.yaml` に `runtime: false` を置く                         | pnpm docs「Settings」の `runtime` は install が runtime を入れないようにする設定で、引数なしの `vp update` の書き換えは止めなかった                                                                                            | 却下     |

`engines.node` は、`devEngines.runtime` の major (24) のうち Vite+ と Void の CLI が動き、`@types/node` が型を持つ API がある範囲に絞る。下限は、`vite-plus` の `engines` の 24 系の下限 (vite-plus 1.0.0 で `^22.18.0 || ^24.11.0 || >=26.0.0`、2026-09-28 に確認)、`void` の `engines` の 24 系の下限 (void 1.12.2 で `^24.22.0 || >=26.12.0`、2026-12-02 に確認)、`@types/node` の minor のうち最も高いものにする。`void` の CLI は、`engines` に合わない Node.js では `void: Node.js 24.22+ or 26.12+ is required.` を出して止まる (2026-11-27、void 1.12.0 を Node.js 24.20.0 で打った)

| 案 (`engines.node`)                                                                              | 評価                                                                                                | 採否     |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------- |
| 24 に絞り、下限を Vite+ と Void の 24 系の下限と `@types/node` の minor のうち最も高いものにする | Vite+ と Void の CLI が動き、型検査を通った API が下限の Node にある範囲だけを許す                  | **採用** |
| 24 に絞り、下限を Vite+ の 24 系の下限だけにする (`@types/node` を見ない)                        | 型検査を通ったコードが、下限の Node に無い API を呼ぶ                                               | 却下     |
| 24 に絞り、下限を Vite+ の 24 系の下限と `@types/node` の minor の高いほうにする (Void を見ない) | Void の CLI (`void prepare`・`void db generate`・`void deploy`) が止まる版を利用者に許す            | 却下     |
| 24 の全体を許す (`^24.0.0`)                                                                      | Vite+ が動かない版 (24.10 以前) を利用者に許す                                                      | 却下     |
| 24 の範囲に `>=26.0.0` を足す                                                                    | 24 の `@types/node` が型を持つ API を 26 のどの minor から持つかが決まらず、26 の側の下限を書けない | 却下     |

pnpm を exact にするのは、minor で解決挙動そのものが変わり、`minimumReleaseAge` や `peerDependencyRules` の扱いが動くと lockfile が手元ごとに割れるためである (ADR-0005)。

Node.js は Vite+ と pnpm の両方が管理しうる。pnpm には Node.js を管理させない。`pnpm-workspace.yaml` に `runtimeOnFail: ignore` を置き、`devEngines.runtime` に `onFail: "ignore"` は書かない (下の「案 (runtime)」)。pnpm の版は `pmOnFail: ignore` で Vite+ に任せる (下の「案 (package manager)」)。
Vite+ の `docs/guide/env.md` は、pnpm と Vite+ の両方が Node.js を管理すると "they can download the same version separately or select different versions, causing inconsistent behavior between commands" と書き、"If your project uses Vite+ to manage Node.js and pnpm versions, add these settings to the project's `pnpm-workspace.yaml` (pnpm 11+)" として `runtimeOnFail: ignore` と `pmOnFail: ignore` を勧める。
2026-11-23 に読んだ pnpm 12.21.0 (b8d38883) のソースでは、`devEngines.runtime` に `onFail` が無ければ、pnpm は Node.js を取りに行かず、版も検査しなかった。runtime を依存に足すのは `onFail` が `"download"` のときだけで ([`engines_runtime_dependencies`](https://github.com/pnpm/pnpm/blob/b8d388835f9a40ee1ac53fbc2d4b58c3ebfa5600/pnpm/crates/package-manifest/src/runtime.rs#L85))、版を検査しないのは `onFail` が無いか `ignore` か `download` のときだった ([`check_runtime`](https://github.com/pnpm/pnpm/blob/b8d388835f9a40ee1ac53fbc2d4b58c3ebfa5600/pnpm/crates/cli/src/cli_args/pre_command/runtime.rs#L58-L61))。2026-11-24 に pnpm 12.21.0 で `node_modules` を消して `vp install` すると、lockfile に runtime の項目は入らず、`node_modules/.bin/node` もできなかった (下の実測)。
pnpm 12.21.0 は、`runtimeOnFail` を置くと `vp add`・`vp remove`・`vp update` でその値を `package.json` の `devEngines.runtime.onFail` に書き足した (pnpm/pnpm#18376。2026-11-24 に観測した)。pnpm 12.24.0 の release notes は "Dependency changes now preserve the runtime policy declared in `package.json` when `runtimeOnFail` is set" と書き、2026-12-03 に 12.25.1 で書き足しは起きなかった。2026-11-23 に読んだ 12.21.0 のソースでは、CLI が読み込んだ manifest に `runtimeOnFail` を当て ([`load_or_create_manifest` と `apply_runtime_on_fail`](https://github.com/pnpm/pnpm/blob/b8d388835f9a40ee1ac53fbc2d4b58c3ebfa5600/pnpm/crates/cli/src/state.rs#L261-L293))、manifest を保存するコマンドがそれをそのまま書き出していた。pnpm docs は `runtimeOnFail` を manifest を編集しない上書きと書くので (`package_json.md`「devEngines.runtime」: "To override the declared `onFail` behavior without editing the manifest, use the `runtimeOnFail` setting")、上流の不具合だった (pnpm/pnpm#18376)。
`runtimeOnFail` が無ければ、宣言に `onFail: "download"` が入ると pnpm が Node.js を取りに行く (pnpm docs「package.json」の「devEngines.runtime」)。`vp env pin` は、`devEngines.runtime` の無い状態から宣言を作ると `onFail: "download"` を入れる (Vite+ の `rfcs/dev-engines.md`「2.4 `vp env pin` write target」)。`runtimeOnFail: ignore` のもとでは、入っても pnpm は Node.js を取りに行かなかった (2026-12-03、pnpm 12.25.1。下の実測)。

| 案 (runtime)                                                          | 評価                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 採否     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `runtimeOnFail` を置かず、`devEngines.runtime` に `onFail` を書かない | Vite+ docs の勧める形から外れる。2026-11-24 に pnpm 12.21.0 で、宣言に `onFail` が無い間、pnpm は Node.js を取りに行かず、`vp add` / `vp remove` で `package.json` も変わらなかった。代わりに、宣言に `onFail: "download"` が入ると pnpm が Node.js を取るので入ったら消す手間が残り、引数なしの `vp update` が `devEngines.runtime` を exact の版に書き換える                                                                                                      | 却下     |
| `pnpm-workspace.yaml` に `runtimeOnFail: ignore` を置く               | Vite+ docs の勧める形。2026-12-03 に pnpm 12.25.1 で、宣言に `onFail: "download"` が入っても pnpm は Node.js を取りに行かず、`vp add`・`vp remove`・`vp update` (引数なしと `'!node'`) で `devEngines.runtime` は変わらなかった (下の実測)。pnpm 12.21.0 では `"onFail": "ignore"` を `package.json` に書き足したが (pnpm/pnpm#18376)、12.24.0 で直った                                                                                                             | **採用** |
| `runtimeOnFail` を環境変数か CLI の flag で渡す                       | 手元ごとに渡す手間があり、Vite+ docs の形 (`pnpm-workspace.yaml` に置く) でない。2026-11-24 に pnpm 12.21.0 で、環境変数の `pnpm_config_runtime_on_fail=ignore` は、宣言を `onFail: "download"` にしても Node.js を取りに行かせなかった。CLI の `--config.runtime-on-fail=ignore` も読まれた。どちらも 12.21.0 では `package.json` に `"onFail": "ignore"` を書き足した。`npm_config_runtime_on_fail` と `.npmrc` の `runtime-on-fail` は pnpm が読まず効かなかった | 却下     |
| `devEngines.runtime` に `onFail: "ignore"` を書く                     | 書き足しの差分は出ない。代わりに、Vite+ が `onFail` に予定する意味を実装すると宣言が飛ばされ ("Entry skipped for resolution; chain continues"、`rfcs/dev-engines.md`「2.3」)、開発環境の Node.js を `devEngines.runtime` で決められなくなる。同じ RFC (7dbec2e8) は、`version` が正しい semver なら `onFail` を "parsed and preserved but not yet acted on" とする                                                                                                  | 却下     |

`pmOnFail: ignore` は、Vite+ が起動した pnpm が `packageManager` の版へ自分で切り替え直す処理を止める (Vite+ の `docs/guide/env.md`: "pnpm 11+'s `pmOnFail` defaults to `download` and may switch back to the version in `package.json`. To let Vite+ control the pnpm version, set `pmOnFail: ignore` in the project's `pnpm-workspace.yaml`")。

| 案 (package manager)         | 評価                                                                                                                                                                                                                                                                                                                                                | 採否     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `pmOnFail: ignore` を置く    | Vite+ docs の勧める形。Vite+ は `packageManager` の版の pnpm を起動するので、上書きが無ければ pin の版で走る。代わりに、`vp env use pnpm@…` で上書きした pnpm や、`vp env off` で使う system の pnpm は、pin と違う版のまま、切り替わらず警告も出さずに走る。そのとき lockfile が pin の版と違う解き方になりうる (上の「pnpm を exact にする」理由) | **採用** |
| 置かない (既定の `download`) | pin と違う版の pnpm が起動すると、pnpm が pin の版を取って切り替え直す。Vite+ の上書きを pnpm が打ち消し、Vite+ と pnpm のどちらが版を決めるかが 2 つに分かれる                                                                                                                                                                                     | 却下     |

2026-10-30 に、global の Vite+ CLI 1.0.0 で、`vp env pin` の書く宣言を確かめた。

| 手順                                                                                        | 結果                                                                    |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `devEngines.runtime` を消してから `vp env pin 24 --force --no-install --target dev-engines` | `{"name":"node","version":"24.22.2","onFail":"download"}` が書かれた    |
| `onFail` の無い `{"name":"node","version":"24"}` に `vp env pin 24 --force --no-install`    | `{"name":"node","version":"24.22.2"}` になり、`onFail` は足されなかった |

`pmOnFail: ignore` を置いたまま、`package.json` の `devEngines.runtime` を `{"name":"node","version":"24"}` にして確かめた。左の列は 2026-11-24 に global の Vite+ CLI 1.7.0 と pnpm 12.21.0 で、右の列は 2026-12-03 に vite-plus 1.7.0 と pnpm 12.25.1 で測った。どちらも、出力を見た install の "using pnpm" はその版だった (`packageManager` の段落は除く)。右の列の `vp add` は `is-odd@3.0.1` で測り、依存を上げた結果は戻した。

| 手順                                                                       | `runtimeOnFail` を置かずに (pnpm 12.21.0)                                                                       | `runtimeOnFail: ignore` を置いて (pnpm 12.25.1)                                                                         |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `node_modules` を消して `vp install`                                       | lockfile に runtime の項目は入らず、`node_modules/.bin/node` もできなかった。`package.json` は変わらない        | `package.json` と lockfile は変わらない                                                                                 |
| `vp add -D is-number@7.0.0`、続けて `vp remove is-number`                  | 変わらない                                                                                                      | 変わらない                                                                                                              |
| 引数なしの `vp update`                                                     | `"version": "24.22.3"` にした                                                                                   | `"version": "24"` のまま。同じ 12.25.1 で `runtimeOnFail` を外すと `"24.23.0"` にした                                   |
| `vp update vitest`                                                         | 変わらない                                                                                                      | 未測                                                                                                                    |
| `vp update '!node'`                                                        | 引数なしの `vp update` と同じ `package.json` の依存の範囲と同じ lockfile。`devEngines.runtime` は `"24"` のまま | 変わらない                                                                                                              |
| `vp update --no-save`                                                      | 変わらない                                                                                                      | 未測                                                                                                                    |
| `runtime: false` を置いて、引数なしの `vp update`                          | `"version": "24.22.3"` にした                                                                                   | 未測                                                                                                                    |
| 宣言に `"onFail": "download"` を書き、`node_modules` を消して `vp install` | lockfile に runtime の項目 (`node@runtime:24.22.3`) が入り、`node_modules/.bin/node` ができた                   | lockfile に runtime の項目は入らず、`node_modules/.bin/node` もできなかった。続けて `vp add` しても宣言は変わらなかった |

2026-11-24 に pnpm 12.21.0 で、`runtimeOnFail` を `pnpm-workspace.yaml` の外から渡し、`vp add -D is-number@7.0.0` で書き足すかと、宣言を `"onFail": "download"` にした `vp install` で効くかを見た。

| 渡し方                                        | `package.json` への書き足し   | 効くか                                            |
| --------------------------------------------- | ----------------------------- | ------------------------------------------------- |
| `pnpm_config_runtime_on_fail=ignore`          | `"onFail": "ignore"` を足した | 効いた (lockfile に runtime の項目が入らない)     |
| `vp add … -- --config.runtime-on-fail=ignore` | `"onFail": "ignore"` を足した | (書き足したので読まれている)                      |
| `npm_config_runtime_on_fail=ignore`           | 足さなかった                  | 効かなかった (lockfile に runtime の項目が入った) |
| `.npmrc` の `runtime-on-fail=ignore`          | 足さなかった                  | 効かなかった                                      |

`packageManager` を exact の `pnpm@12.20.0` にした写しで、引数なしの `vp update` を 4 通り打った。pin の版で走らせた場合 (12.20.0 で走った) と `VP_PACKAGE_MANAGER=pnpm@12.21.0` で走らせた場合を、`pmOnFail: ignore` を置いたときと外したときで打った。外すと、`VP_PACKAGE_MANAGER` を付けても 12.20.0 で走った。どの場合も `packageManager` は動かなかった。

同じ版を `.mise.toml` の `[tools]` にも宣言すると、2 つの宣言は別々に解決される。
2026-09-02 の実測では mise が 24.12.0、Vite+ が 24.20.0 を選び、`vp env doctor` が PATH 上の `node` を「vp shim ではない」と警告した。
出所を 1 つにして食い違いを消す。

| 案                                         | 評価                                                                                                                               | 採否     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `package.json` を出所にし Vite+ が解決する | Vite+ が既定で見る場所と一致し、宣言が 1 つになる                                                                                  | **採用** |
| `.mise.toml` の `[tools]` を出所にする     | Vite+ は `package.json` を見続けるので二重宣言が残り、食い違いは検出も解消もされない                                               | 却下     |
| mise に `package.json` を読ませる          | 解決するのが mise と Vite+ の 2 つになる。mise が `node` / `pnpm` を PATH へ注入し直すため、`disable_tools` で止めている衝突が戻る | 却下     |
| 両方に宣言し、一致を整合検査で強制する     | 宣言が 2 つある状態は変わらず、検査の維持コストだけが増える                                                                        | 却下     |

### mise を選ぶ理由

| 候補      | 対象ツールの網羅       | 学習コスト      | クローン後の手順                    | 備考                                     |
| --------- | ---------------------- | --------------- | ----------------------------------- | ---------------------------------------- |
| **mise**  | ○                      | 低 (TOML)       | `mise trust && mise install`        | 環境変数と daemons を兼ねる              |
| asdf      | △ プラグイン追加が要る | 低              | プラグイン手動追加 + `asdf install` | mise の下位互換                          |
| proto     | ×                      | 低              | `proto install`                     | moonrepo エコシステム前提                |
| volta     | × Node.js のみ         | 低              | `volta install`                     | pnpm の版を宣言できない                  |
| devbox    | ○                      | 低〜中          | `devbox shell`                      | 裏で Nix を入れる。ディスク消費が大きい  |
| nix flake | ○                      | 最高 (Nix 言語) | `nix develop`                       | 再現性は最も高いが属人化のリスクが大きい |

この表は 2026-08-17 に、版の pin も mise に持たせる前提で比べたものである。
版の解決は Vite+、タスクは Vite Task が持つが、Node.js と pnpm 以外のツールと `[env]` の担い手としての比較はそのまま成り立つ。

宣言だけでは効かないので、mise のシェル hook を導入手順に含める (`docs/guides/dependencies-and-toolchain.md`「手元の環境を用意する」)。

### Vite+ を選ぶ理由

bundler (Vite / Rolldown)、linter (oxlint)、formatter (oxfmt)、test runner (Vitest) の版を 1 パッケージが exact pin して束ねる。
個別に組むと、lint の設定形式・formatter の整形規則・test runner の解決規則がそれぞれ独立に動き、その組み合わせの検証を自分で持つことになる。

代償として、Vite+ が版を管理するパッケージ群は Vite+ のリリース単位でしか動かせない。
この制約が依存更新のゲートに与える影響は ADR-0005 が持つ。

### built-in と同名の script は `build` だけを置く

Vite+ の `docs/guide/local-cli.md`「Best Practices」は、`vp` を呼ぶ scripts を `package.json` に置くことを、global の CLI と併用する場合も含めて勧める ("whether you use both CLIs or only the project-local CLI")。例は `dev` / `check` / `test` / `build` の 4 つで、どれも中身が `vp <name>` である。script の中の `vp` は `node_modules/.bin` から解決する。
勧める利点は、例のコードブロックのあとに置かれた、節の最後の段落にある: "After installing the project's dependencies, contributors can run these scripts through their package manager, such as `pnpm run dev` or `npm run dev`, without being required to install the global CLI." global の CLI を入れていない環境でも、package manager から走らせられることである。

- 開発者の入口 (`check` / `test` / `dev`) は足さない。このリポジトリの開発者は README のセットアップで global の `vp` を入れ、`vp install` も `vp run` のタスクも `.mise.toml` のタスクの `run` もそれを前提にするので、上の利点が当てはまらない。足すと `vp <name>` を打つたびに stderr に note が出る (Consequences)
- `dev` には別の理由もある。`"dev": "vp dev"` は `--strictPort` を持たず、使用中なら Vite が次の空き port へずらす (Vite docs の `server.port`: "if the port is already being used, Vite will automatically try the next available port")。`serve` のタスクは同じ既定の port で起動し、使用中なら止まる。`dev` を置くと、起動した順で port が変わる入口が 1 つ増える
- `build` は、global の `vp` を入れない環境が `pnpm run build` で走らせる入口として残す。公式が勧める利点がそのまま当てはまる場面である。代償として、`vp build` を打つたびに note が出る (Consequences)
- `start` は置かない。`vp build` の成果物は Cloudflare Workers の Worker (`dist/ssr/`) と静的な asset (`dist/client/`) で、`node` で起動する入口が無い。手元で成果物を動かすのは `vp preview`、本番へ出すのは `void deploy` である。`node` で動く成果物は、`void.config.ts` の `target` を Node.js・Bun・Deno にしたときだけ出る (Void の docs「Deployment」の Other runtimes)

| 案                                                   | 評価                                                                                                                                                                                                                                                          | 採否     |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 開発者の入口は足さず、`build` だけを残す             | global の `vp` の無い環境は `pnpm run build` で走らせられる。開発者は `vp check` / `vp test` をそのまま打つ。note は `vp build` でだけ出る                                                                                                                    | **採用** |
| built-in と同名の script を置かない (`build` も外す) | `vp build` の note も消えるが、global の `vp` の無い環境は `pnpm exec vp build` と打つことになる (`docs/guide/local-cli.md` の "Without the global CLI, prefix interactive commands with your package manager's local-binary executor, such as `pnpm exec`.") | 却下     |
| 公式の例のうち `check` / `test` も足す               | `pnpm run check` のように package manager からも打てるが、開発者は global の `vp` を入れるので使い道が無い。`vp check` / `vp test` を打つたびに note が出る                                                                                                   | 却下     |
| 公式の例の 4 つをすべて置く                          | 上に加え、`pnpm run dev` は使用中の port から次の空き port へずれ、起動した順で port が変わる                                                                                                                                                                 | 却下     |

### 検討した選択肢

| 案                                                 | 評価                                                               | 採否     |
| -------------------------------------------------- | ------------------------------------------------------------------ | -------- |
| mise + Vite+                                       | 宣言が 2 ファイルに閉じ、クローン後の手順が最小になる              | **採用** |
| バージョン管理を各自に任せる                       | 手元ごとに解決結果が割れ、再現しない失敗の切り分けに時間を取られる | 却下     |
| Vite / ESLint / Prettier / Vitest を個別に構成する | 4 つの版と設定の整合を自分で持つ。組み合わせの検証も自前になる     | 却下     |

## Consequences

- Node.js と pnpm 以外のツールは `.mise.toml` の `[tools]` へ宣言する (`docs/guides/dependencies-and-toolchain.md`「手元の環境を用意する」)
- 開発者のグローバル mise 設定が `node` や `pnpm` を持っていても、2026-09-02 の実測では `.mise.toml` の `[settings] disable_tools` がその PATH 注入を止めた。設定前は `mise env` の PATH に `installs/node/24/bin` と `installs/pnpm/latest` が `~/.vite-plus/bin` より前に入り、設定後は両方が消えて `node` が vp の shim (24.20.0) に解決した
- Vite+ の shim は `pnpm` を含み、素の `pnpm` は `packageManager` の版に解決される (Vite+ の `docs/guide/env.md`「Package-Manager Selection」)。corepack などで別に入れなくてよい (`docs/guides/dependencies-and-toolchain.md`「手元の環境を用意する」)
- `runtimeOnFail: ignore` は Node.js 以外にも効く。Vite+ の `docs/guide/env.md` は Bun と Deno を挙げ、pnpm docs「Settings」の `runtimeOnFail` は、pnpm 12.5.0 から `requires-python` に合わない Python の interpreter も取得せずに使い、12.11.0 から Rust の toolchain を入れないと書く。pnpm にそれらを取らせるプロジェクトにするときは、この設定を見直す
- Vite+ の更新は同梱ツールの一括更新になる。更新 PR で見るものは `docs/guides/dependencies-and-toolchain.md`「依存を上げたときに見直すもの」にある
- `vp <name>` は組み込みコマンド、`vp run <name>` は `package.json` の script か `vite.config.ts` のタスクを指す。同名の script の中身が `vp <name>` でなければ、両者は別のものを走らせる (`docs/guide/run.md`「Built-in Commands vs Scripts」)。実行前に `package.json` と `vite.config.ts` を確認する
- `build` の script があるので、2026-10-02 に vp 1.0.0 で `vp build` を打つと、stderr に ``note: You are running `vp build` as a Vite+ built-in command. If you meant to run the build npm script, use `vpr build` instead.`` が出た。`build` を残す代償である。同じ日に vp 1.0.0 で、`check` と `test` の script を一時的に置くと、`vp check` と `vp test` にも同じ note が出た

## 出典

この ADR が `node_modules/void/docs/` のパスで挙げた Void の docs は、書いた時点に同梱されていた v1.4.0 か v1.5.0 を読んだ (行に版を書いたものはその版。版の無い行は、その行を書いた commit の `package.json` の `void` の版を読んだ。commit は `git blame -w -M` で引く (同じファイルの中で動いた行も、書いた commit まで辿る))。固定した版は `https://github.com/voidzero-dev/void/tree/v<版>/docs` の下の同じパスにある。同梱の `node_modules/void/docs/` は今入っている Void の版のもので、読んだ版と同じ内容とは限らない。

- Void の docs「Deployment」の Other runtimes (`node` で動く成果物は `target` を Node.js・Bun・Deno にしたときだけ): `node_modules/void/docs/guide/deployment.md`
- アプリの環境変数を `env.ts` に宣言して `void/env` で読む形、ローカルと本番の値の渡し方、検証の契機: Void docs「Environment variables」(https://github.com/voidzero-dev/void/blob/v1.5.0/docs/guide/env-vars.md)
- 秘密の置き場 (Local development と Production server values。2026-11-24 に原文を確認): Void docs「Environment variables」、v1.11.0 (https://github.com/voidzero-dev/void/blob/v1.11.0/docs/guide/env-vars.md)
- `env.ts` に宣言した server の値を `worker.vars` に置くと production の build が弾くこと: Void docs「Configuration」の `worker` (https://github.com/voidzero-dev/void/blob/v1.5.0/docs/reference/config.md)
- `BETTER_AUTH_SECRET` を deploy が作ることと、dev が secret を要らないこと: Void docs「Authentication」の Behavior (https://github.com/voidzero-dev/void/blob/v1.5.0/docs/guide/auth.md)
- dev で `env.ts` に宣言した `VITE_*` を `.env` から読んでブラウザへ渡す処理と、`envDir: false` のときに build の `.env` の値を消す処理が走らないこと: Void 1.5.0 の `packages/void/src/plugin-env-schema.ts` の `applyClientValuesToViteEnv` と `stripLocalClientEnv` (https://github.com/voidzero-dev/void/blob/v1.5.0/packages/void/src/plugin-env-schema.ts)
- Vite+ の runtime 解決順と `packageManager` による package manager shim、`vp env pin` の書き込み先: `node_modules/vite-plus/docs/guide/env.md`
- `vp env pin` が範囲を exact の版に解決して書くこと: `node_modules/vite-plus/docs/guide/env.md`「Manage」の `vp env pin` の項と Examples (`vp env pin node@26  # Pin Node.js 26 to an exact version`)、Vite+ の `rfcs/dev-engines.md`「2.4 `vp env pin` write target」(https://github.com/voidzero-dev/vite-plus/blob/102fe8edad2c45690f24830feee30bfe242817ee/rfcs/dev-engines.md)、`resolve_version_for_pin` (https://github.com/voidzero-dev/vite-plus/blob/102fe8edad2c45690f24830feee30bfe242817ee/crates/vp_global_cli/src/commands/env/pin.rs)
- pnpm に Node.js と pnpm の版を管理させない設定: Vite+ の `docs/guide/env.md`「Node.js Selection」の tip と「Package-Manager Selection」(https://github.com/voidzero-dev/vite-plus/blob/v1.7.0/docs/guide/env.md)
- `runtimeOnFail` が manifest を編集しない上書きであること: pnpm docs「package.json」の「devEngines.runtime」(https://github.com/pnpm/pnpm.io/blob/29f86c5f4170e6fc0477c5ef90b4d8160f8902aa/docs/package_json.md#devenginesruntime)
- `runtimeOnFail` と `pmOnFail` の意味: pnpm docs「Settings」(https://github.com/pnpm/pnpm.io/blob/29f86c5f4170e6fc0477c5ef90b4d8160f8902aa/docs/settings/cli.md)
- `pnpm update` が `devEngines.runtime` の範囲を動かす版: pnpm の v12.6.0 の release notes (https://github.com/pnpm/pnpm/releases/tag/v12.6.0)
- `runtimeOnFail` を置いても `package.json` に書き足さなくなった版と、範囲を exact の版で上書きする不具合の修正: pnpm の v12.24.0 の release notes (https://github.com/pnpm/pnpm/releases/tag/v12.24.0)
- `vp env pin` が新しく作る宣言に `onFail: "download"` を入れること: Vite+ の `rfcs/dev-engines.md`「2.4 `vp env pin` write target」(https://github.com/voidzero-dev/vite-plus/blob/7dbec2e86211278d283555f0f4acc848e1be0f89/rfcs/dev-engines.md)
- Vite+ が `vp create` に予定する `devEngines.runtime` の形: Vite+ の `rfcs/dev-engines.md`「5.1 `vp create` (new projects)」(https://github.com/voidzero-dev/vite-plus/blob/102fe8edad2c45690f24830feee30bfe242817ee/rfcs/dev-engines.md)
- Vite+ が `devEngines.runtime` の範囲から版を選ぶ処理: `resolve_version_for_project` (https://github.com/voidzero-dev/vite-plus/blob/102fe8edad2c45690f24830feee30bfe242817ee/crates/vp_js_runtime/src/runtime.rs)
- `pnpm update` が runtime と package manager の版を `package.json` へ書き戻す仕様と `--no-save`: pnpm docs「pnpm update」(https://github.com/pnpm/pnpm.io/blob/29f86c5f4170e6fc0477c5ef90b4d8160f8902aa/docs/cli/update.md)
- Vite+ が `devEngines.runtime.onFail` を今は使わないことと、予定する意味: Vite+ の `rfcs/dev-engines.md`「2.3 `onFail` semantics」(https://github.com/voidzero-dev/vite-plus/blob/7dbec2e86211278d283555f0f4acc848e1be0f89/rfcs/dev-engines.md)
- Vite+ が勧める `package.json` の scripts の形: `node_modules/vite-plus/docs/guide/local-cli.md`「Best Practices」(https://github.com/voidzero-dev/vite-plus/blob/v1.0.0/docs/guide/local-cli.md#best-practices)
- built-in と `vp run` の script の違い: `node_modules/vite-plus/docs/guide/run.md`「Built-in Commands vs Scripts」(https://github.com/voidzero-dev/vite-plus/blob/v1.0.0/docs/guide/run.md)
- command の中の `vp run` の展開、タスクの並列、タスクへの引数: `node_modules/vite-plus/docs/guide/run.md`「Nested `vp run`」「Concurrency」「Additional Arguments」(https://github.com/voidzero-dev/vite-plus/blob/v1.1.0/docs/guide/run.md)
- Vite+ の CI の例: `node_modules/vite-plus/docs/guide/ci.md`「GitHub Actions」(https://github.com/voidzero-dev/vite-plus/blob/v1.1.0/docs/guide/ci.md)、`node_modules/vite-plus/docs/guide/github-actions-cache.md` (https://github.com/voidzero-dev/vite-plus/blob/v1.1.0/docs/guide/github-actions-cache.md)
- 失敗した step が自動で開くこと: https://docs.github.com/en/actions/how-tos/monitor-workflows/use-workflow-run-logs
- ログを折り畳む `::group::`: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands
- 使用中の port を Vite が次の空き port へずらすこと: https://vite.dev/config/server-options#server-port
- 使用中の port なら Vite を終了させる `server.strictPort`: https://vite.dev/config/server-options#server-strictport
- 使用中の port なら Storybook を終了させる `--exact-port`: https://storybook.js.org/docs/api/cli-options
- ブラウザが接続を拒む bad port の表: https://fetch.spec.whatwg.org/#port-blocking
- Vite Task のタスクの定義、`command` の配列、`cache`、`run.cache`: `node_modules/vite-plus/docs/config/run.md` (https://github.com/voidzero-dev/vite-plus/blob/v1.1.0/docs/config/run.md)
- キャッシュの有効化の優先順位と、キャッシュが効くタスクの環境変数: `node_modules/vite-plus/docs/guide/cache.md`「When Is Caching Enabled?」「Environment Variables」(https://github.com/voidzero-dev/vite-plus/blob/v1.1.0/docs/guide/cache.md)
- キャッシュを切ったタスクの環境変数 (`plan_task_as_execution_node` と `effective_cache_config`、vite-plus 1.1.0 の `Cargo.toml` が pin する rev): https://github.com/voidzero-dev/vite-task/blob/7d69d6577ecf6bd83deee32186de59918a712873/crates/vt_plan/src/plan.rs
- キャッシュを切ったタスクの stdio: https://github.com/voidzero-dev/vite-task/blob/7d69d6577ecf6bd83deee32186de59918a712873/docs/stdio.md
- ジョブごとの課金の切り上げ: https://docs.github.com/en/billing/reference/actions-runner-pricing
- private のリポジトリで artifact がプランの枠を使うこと: https://docs.github.com/en/billing/concepts/product-billing/github-actions
- pull request の run のキャッシュの範囲、キャッシュの容量と消される順、`cache-mode` を書かない run の既定: https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching
- `cache-mode` の値: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#cache-mode
- context を使えるキー: https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability
- setup-vp の `cache-save` (「Control cache saving」): https://github.com/voidzero-dev/setup-vp/blob/v1.21.2/README.md
- setup-vp の依存キャッシュの key と restore key: https://github.com/voidzero-dev/setup-vp/blob/v1.21.2/src/cache-restore.ts
- mise の `[env]` の値が届く経路: https://github.com/jdx/mise/blob/v2026.9.18/docs/environments/index.md
- mise の daemons (experimental の要件、自動 port、port の変数、port の重なり、proxy): https://github.com/jdx/mise/blob/v2026.9.18/docs/daemons.md
- mise の daemons の前に pitchfork を入れておくこと、タスクを走らせる daemon (「Daemons that run a task」)、port の変数が届く先 (「Port environment variables」): https://github.com/jdx/mise/blob/v2026.10.3/docs/daemons.md
- mise が既定でタスクに stdin をつながないこと (「Interactive input」): https://github.com/jdx/mise/blob/v2026.10.3/docs/tasks/running-tasks.md
- mise のタスクの `interactive`: https://github.com/jdx/mise/blob/v2026.10.3/docs/tasks/task-configuration.md
- mise の daemons が pitchfork を toolset に足すサブコマンドを `start`・`restart`・`register` に絞る判定 (`install`): https://github.com/jdx/mise/blob/v2026.10.3/src/cli/daemons.rs
- mise の daemons が pitchfork を toolset に足す条件 (`toolset_resolved`)、PATH から実体を探す順序 (`Runtime::from_toolset`)、pitchfork の下限 (`supports_external_config`、`supports_argv_run`): https://github.com/jdx/mise/blob/v2026.10.3/src/daemons/runtime.rs
- mise のツールの版の書き方 (前方一致と `prefix:`): https://github.com/jdx/mise/blob/v2026.10.3/docs/configuration.md
- pitchfork が外部の設定の登録を持った版: https://github.com/jdx/pitchfork/blob/v2.25.0/CHANGELOG.md
- pitchfork が daemon をシェルを通さずに起動できるようになった版: https://github.com/jdx/pitchfork/blob/v2.28.0/CHANGELOG.md
- mise の `experimental` の設定: https://github.com/jdx/mise/blob/v2026.9.18/settings.toml
- mise の `min_version` (「Minimum mise version」): https://github.com/jdx/mise/blob/v2026.9.18/docs/configuration.md
- npm の `devEngines` 仕様: https://docs.npmjs.com/cli/v11/configuring-npm/package-json#devengines
- mise の `disable_tools` と、設定をローカル config へ置けること: https://mise.jdx.dev/configuration/settings.html
- mise が読む Node.js のバージョンファイル (`devEngines` は idiomatic version file 扱いで既定 off): https://mise.jdx.dev/lang/node.html
