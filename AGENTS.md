# AGENTS.md - void-cloudflare-template

プロジェクト概要・技術スタック・セットアップ・ドキュメント一覧は `README.md` を参照。

<!-- intent-skills:start -->

## Skill Loading

Use the repository’s installed Intent. If it is unavailable, report the missing dependency instead of downloading a replacement.
Before editing files for a substantial task:

- Run `pnpm exec intent list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm exec intent load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

## コマンド（クイックリファレンス）

```bash
mise run serve   # dev server を worktree の port で前面に起動する。エージェントのシェルでは mise daemons start serve で起動し、mise daemons stop serve で止める
vp run verify    # マージ前に通す。手順は vite.config.ts の verifySteps が持ち、CI は手順ごとに step を分けて同じタスクを走らせる
```

## 開発上の注意

- `vp run verify` は、ルートの `.env` に `BETTER_AUTH_SECRET` が無いと `verify:security-headers` と `verify:auth-redirect` で落ちる。`.env` は ignore 済みで、`vp preview` が起動のたびに読み、preview の Worker はそこからだけ secret を受ける。書き方は `docs/guides/auth.md`「preview に secret を渡す」
- dev の起動ログに `Local database already has application tables but no Void migration history` が出たら `vp exec void db reset` で dev の D1 を作り直す。dev は ready になるが migration が当たっていない。reset は dev で登録したユーザーも消す (`docs/guides/database.md`「dev の D1 を作り直す」)
- dev server と Storybook を background で動かすときは `mise daemons start serve` (`storybook`) で起動し、`mise daemons stop <同じ名前>` で止める。起動した pid にだけ SIGTERM を送ると、port を持つ子孫の node が残ることがあり、残ると次の `mise run serve` が port を取れずに終わる (`docs/guides/dependencies-and-toolchain.md`「dev server と Storybook を止める」)
- 依存は `vp add` / `vp remove` で足し外し、pnpm / npm / yarn で足し外さない。入口を `vp` にそろえる (`npm` はこのリポジトリの `catalog:` を読めず `EUNSUPPORTEDPROTOCOL` で止まる)。`vp` が中継しないサブコマンドは素の `pnpm` で打つ (`pnpm peers check`)。出典は `docs/guides/dependencies-and-toolchain.md`「依存を足す・外す」。一回限りの実行は `vp dlx`、devDependency 済みなら `vp exec`。Vitest / Oxlint / Oxfmt は Vite+ が内包するので install しない
- Void の CLI は `vp exec void <コマンド>` で打つ。末尾の Void の節が案内する `node_modules/void/docs/` と skill の `void …` にも `vp exec` を付ける。Cloudflare の本番に触れるコマンドは、`void deploy` に `--platform cloudflare` を付け、`.void/project.json` の無い作業ツリーでは `void secret` の前に `void connect --platform cloudflare` を打つ (`docs/guides/deployment.md`「本番の秘密を足す」)
- Node.js の版は `package.json` の `devEngines.runtime` を直接書き換えて変え、`vp env pin` で書かない。`vp env pin` は範囲を渡しても exact の版に解決して書く (ADR-0004)
- **worktree のパスに `+` を含めない**。story の project が、事前バンドルのキャッシュが無い初回の実行で落ちる (`docs/guides/testing/configuration.md`「テストを走らせる」)。`EnterWorktree` は名前の `/` を `+` へ変換するので、`/` を含まない名前を渡す
- 依存の追加と更新には公開後 3 日の待機が効く（`pnpm-workspace.yaml` の `minimumReleaseAge`）。前倒しの条件は ADR-0005
- patch は `vp pm patch <pkg>` を版を付けずに打って作り、作り直すときも同じにする。版を付けると既にある patch が編集用のディレクトリに当たらず、`vp pm patch-commit` の `ERR_PNPM_UNUSED_PATCH` の案内どおりにキーを消すと、元の変更が黙って消えた (2026-10-01、pnpm 11.28.0。`docs/guides/dependencies-and-toolchain.md`「patch を当てる」)
- `vp migrate` が `pnpm-workspace.yaml` の catalog に、`.github/dependabot.yml` の `vite-plus` グループの `patterns` に当たらない依存を足したら、その `patterns` と `minor-and-patch` の `exclude-patterns` の両方に足す。`patterns` にだけ足すと `minor-and-patch` の PR に入り、どちらにも足さないと `vite-plus` と別の PR で上がる (`docs/guides/dependencies-and-toolchain.md`「Vite+ を上げる」)
- `vp migrate` が catalog に足した依存が、`vitest` のように `vite-plus` と別の日に公開され、既存の `ignore` に当たらないなら、`.github/dependabot.yml` の `ignore` にも `dependency-name` だけで足し、撤去条件を書く。足さないと、同梱の版より先へ上げる PR ができる (ADR-0005)
- Intent の `list` の stderr に、`intent.skills` に無い skill の notice が出たら (エージェントのセッションでは数だけが出る)、`package.json` の `intent.skills` と `intent.exclude` のどちらに足すかをユーザーに尋ねる。エージェントの判断で足さない (`docs/guides/dependencies-and-toolchain.md`「依存の agent skill を Intent に許す」)

## テストの実行

- テストの置き場所は壊れる原因で分ける (`docs/guides/testing/configuration.md`「テストの種別と置き場所」)。アプリのテストは `src/` のコードの隣か `tests/` に置き、接尾辞で種別を分ける。Void の規約のディレクトリのコードのテストは、`tests/` の下に規約のディレクトリの階層を写して置き (`tests/pages/layout.test.tsx`)、helper は `<名前>.test-helpers.ts(x)` と名付ける。規約のディレクトリの中に置くと、どの project にも集められない (`_` で始めても同じ)。`_` で始めない `pages/` の下のファイルは、Void がページとして読む。単体は `*.test.ts` (Node で動くテストのうち、ローカルの TZ に触れうるモジュールのテストは `*.tz.test.ts`)、ブラウザは `*.test.tsx`、型だけのテストは `*.test-d.ts` (`vp check` が検査し、`vp test run` は集めない)。スクリプトは `scripts/**/*.test.ts` (`scripts/checks/**` を除く)、設定と文書の整合検査は `scripts/checks/integrity/`、ビルド成果物の検査は `scripts/checks/runtime/` (vitest の project ではなく `vp build` の後に走らせる)。新しいテストファイルの最初の Write の時点で `paths` の rules が効くかは確かめられていない (ADR-0003)
- `vp test run <path>` で 1 回実行する。watch は `vp test watch` (`docs/guides/testing/configuration.md`「テストを走らせる」)
- `vp test` を複数並行で走らせない。orphan の runner が残ると後続が collection エラーで巻き添えになる。kill 後は `ps` で残存を確かめる。スクリプトが子として起動し、全部の終わりを待つ並列 (`scripts/time-zones/run-tests.ts`) は除く。親だけを kill すると子の vitest が残るので、子も `ps` で確かめる (`docs/guides/testing/configuration.md`「テストを走らせる」)
- background で走らせるときはパイプを付けない。buffering で完了まで出力が見えず、ハングと実行中を区別できない
- worktree では中へ cd してから `vp install` と `vp test run` を打つ。`--root <worktree>` で指すと、story の project が cd した側の clone の story を集めて落ちる (`docs/guides/testing/configuration.md`「テストを走らせる」)
- `vp check` がコードを変えずに 2 回続けて結果が割れたら、上流の非決定的な発火 (`typescript/no-unnecessary-type-assertion`) を疑う。`vp lint --threads=1` でも揃わない (`docs/guides/lint/configuration.md`「`vp check` の結果が割れたら」)

## Storybook の skill と tools

UI と story を触る前に `vp exec storybook skills` で skill の一覧を出し、story を書くなら `write-stories`、走らせるなら `test-stories` を `vp exec storybook skills <id>` で読んで従う (`docs/guides/storybook.md`「Storybook の CLI を使う」)。ただし play を書く範囲は `write-stories` ではなく `docs/guides/storybook.md`「カタログと play の範囲」に従い、操作で状態が変わる部品にだけ書く。この節は、CLI が `--help` に出ないことがあるので、AGENTS.md を削るときも消さない。**`vp exec storybook --help` の一覧に `skills` と `tools` は出ないことがある**ので、見落としやすい (`docs/guides/storybook.md`「Storybook の CLI を使う」)。

- 部品の props・API・使い方は `vp exec storybook tools docs list` / `docs show` で答える。ソースや型定義から答えない
- 部品を使う story は `vp exec storybook tools stories find-by-component` で探す。Storybook を起動しなくても引ける (`docs/guides/storybook.md`「Storybook の CLI を使う」)
- MCP (`@storybook/addon-mcp`) は入れない。MCP の登録は URL を 1 つしか持てず、worktree ごとに変わる Storybook の port へ配れない (`docs/guides/storybook.md`「Storybook の CLI を使う」)

## 仕様書・設計判断

- `docs/decisions/` - ADR。ツールチェーン・lint 方針・型の作り方・UI 基盤を変える前に、`docs/decisions/README.md` の一覧で該当する ADR を探す
- `docs/guides/` - 設計ガイド。部品をまたぐ作法の規範と説明と手順。rules の項目が出典として節を指す

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs from `vite-plus/test`, for example `import { describe, expect, it } from 'vite-plus/test'`, not from `vitest`. A single `vite-plus` install provides them.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

<!--injected-by-void-v1.18.1-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->
