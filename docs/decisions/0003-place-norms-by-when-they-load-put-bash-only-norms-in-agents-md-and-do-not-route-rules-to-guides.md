# ADR-0003: 規範の置き場所は読み込まれる契機で決め、Bash で打つだけの操作の規範の写しは AGENTS.md に置き、rules は設計ガイドを import せず読むようにも書かない

- Status: Accepted
- Date: 2026-12-03
- 関連: ADR-0001 (文書の層と参照の向き) / ADR-0002 (rules の 1 項目に書くもの)

## Context

規範は、読み込まれて初めて効く。Claude Code が規範を読み込む契機は置き場所ごとに違う。

| 置き場所                                                 | 読み込まれる契機                                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md` (`CLAUDE.md` が `@AGENTS.md` で import する) | セッションの開始時                                                                                                     |
| `.claude/rules/` (`paths` なし)                          | セッションの開始時 (AGENTS.md と同じ)                                                                                  |
| `.claude/rules/` (`paths` あり)                          | `paths` に一致するファイルに Claude が Read・Write・Edit を使ったとき。`cat` などで 1 つのファイルを Bash で見たときも |

`vp test run` やパッケージ操作のように Bash でコマンドを打つだけの操作は、ファイルを読まずに始まる。
その操作の規範を `paths` つきの rules に置くと、操作の途中で一致するファイルを読み書きしない限り読み込まれない。

rules の外にある文書 (`docs/guides/` の設計ガイド。ADR-0001) へ Claude を届ける方法も、読み込まれる契機で決まる。2026-09-24 に Claude Code 2.1.280 で、検証用のリポジトリを使い各 2 回測った。

| 届け方                                                       | 結果                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paths` つきの rules から `@docs/guides/x.md` を import する | `paths` に一致するファイルを触らなくても、起動時に読み込まれた。どのツールも使わせない問いで、import 先に書いた合言葉を答えた                                                                                                                                          |
| rules に「作業の前に `docs/guides/x.md` を読む」と書く       | 2 回とも読まれなかった。memory docs の "Claude sees `AGENTS.md` only if it decides to open the file" (CLAUDE.md から言葉で AGENTS.md を読むよう指示した場合の記述) と同じ振る舞い                                                                                      |
| skill に置き、`paths` を付ける                               | 自分では測っていない。skills docs は `paths` を「skill を有効にするファイル」とし、一般の記述として、通常のセッションで context に載るのは skill の description で、本文は呼ばれたときに読み込まれるとする。`paths` で有効になったときに本文を読み込むかは書いていない |

## Decision

**規範は、それが要る場面で読み込まれる置き場所に置く。Bash で打つだけの操作の規範の写しは `AGENTS.md` に置く (本体はガイドか ADR。ADR-0001)。rules は設計ガイドを import せず、読むようにも書かない。rules と AGENTS.md は本体と同じ規範を自分でも持ち、ガイドの節は出典として指すだけにする。`CLAUDE.md` は `@AGENTS.md` の import の 1 行だけを持つ。**

| 規範が要る場面                                                 | 写しの置き場所                  |
| -------------------------------------------------------------- | ------------------------------- |
| 特定のファイルを読んで編集するとき                             | `paths` つきの `.claude/rules/` |
| Bash でコマンドを打つだけの操作 (テストの実行、依存の操作など) | `AGENTS.md`                     |

- `AGENTS.md` が大きくなりすぎたら、ファイルを読む場面の規範を `paths` つきの rules へ分ける
- ファイルを読む前に要る規範 (新しいファイルを書き始める前の手順) と、Bash で打つだけの操作に要る規範は、`AGENTS.md` 自身にも写す。`AGENTS.md` から rules やガイドを「読む」と言葉で誘導しても、読まれる保証は無い。根拠は、rules から言葉で誘導した場合に 2 回とも読まれなかった上の測定と、CLAUDE.md から言葉で AGENTS.md を読むよう指示した場合について memory docs が書く "Claude sees `AGENTS.md` only if it decides to open the file" である。AGENTS.md からの誘導そのものは測っていない。memory docs は `paths` の rules が Write でも読み込まれるとするが、新しいファイルの最初の Write の中身を決める時点で rule が context にあるかは書いておらず、測っていない

### 検討した選択肢

| 案                                 | 評価                                                                                       | 採否     |
| ---------------------------------- | ------------------------------------------------------------------------------------------ | -------- |
| 読み込まれる契機で置き場所を決める | Bash だけの操作にも規範が届き、ファイルを読む場面の規範は必要なときだけ context に載る     | **採用** |
| すべて `AGENTS.md` に置く          | 取りこぼしは無いが、毎セッション全文が載る。公式 docs は長いファイルほど遵守が下がるとする | 却下     |
| すべて `paths` つきの rules に置く | context は節約できるが、ファイルを読まない操作の規範が読み込まれない                       | 却下     |
| `paths` なしの rules に分ける      | 開始時に読み込まれるので `AGENTS.md` と同じ量が載り、読み手が見る場所だけが増える          | 却下     |

設計ガイドへの届け方で比べた案は次のとおり。

| 案                                                       | 評価                                                                                                                                                                                                                                                                                                                                                    | 採否     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| rules が規範を自分で持ち、ガイドの節は出典として指すだけ | ガイドまで辿らなくても規範が効く                                                                                                                                                                                                                                                                                                                        | **採用** |
| rules から `@` で import する                            | `paths` つきの rules からでも起動時に読み込まれた (上の測定)。全ガイドが毎セッションの context に載る                                                                                                                                                                                                                                                   | 却下     |
| rules を道案内にし、ガイドを読むよう書く                 | 2 回とも読まれなかった (上の測定)。規範がガイドにしか無いと効かない                                                                                                                                                                                                                                                                                     | 却下     |
| skill に置く                                             | skills docs は `paths` を skill を有効にするファイルとするが、一致したときに本文を読み込むかは書いていない。skill の本文は呼ばれたときに読み込まれるという一般の記述から、一致しても Claude が呼ぶまで本文は載らないと推論した (測っていない)。`paths` の rules は一致したときに本文が読み込まれると docs が書くので、規範を載せる確かさで rules に劣る | 却下     |
| Storybook の docs (MDX) に置く                           | UI 部品に付く文書で、lint・テスト・依存の主題を置けない。agent 向けの機能は "Storybook's AI capabilities are currently in preview."                                                                                                                                                                                                                     | 却下     |

Claude Code に `AGENTS.md` を読ませる形で比べた案は次のとおり。memory docs の「AGENTS.md」の節が挙げる形のうち、テンプレートのファイルで配れるものを比べた。**Project instructions** の設定 (`claude-md-and-agents-md` など) は、project と local の設定ファイルでは無視される ("ignores it in project and local settings files") ので配れない。言葉で `AGENTS.md` を読むよう書く形は、Claude が開くと決めたときだけ読まれる (上の測定と同じ)。`SessionStart` の hook で `AGENTS.md` を出す形は、同じ節が外すよう書き、Claude Code が直に読むと内容が二重に載る。

| 案                                                              | 評価                                                                                                                                                                                                                                                                                                   | 採否     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `CLAUDE.md` に `@AGENTS.md` の import だけを書く                | memory docs が、Claude Code が `AGENTS.md` を直に読まないセッションで 1 つのファイルを共有する形として示す。Windows でも、tarball で取っても壊れない                                                                                                                                                   | **採用** |
| `CLAUDE.md` を `AGENTS.md` への symlink にする                  | memory docs は、clone する人が Windows で作業するなら import にするよう書く。Windows では symlink を作るのに権限が要り、`core.symlinks` が無いと Git が 1 行のテキストとして checkout する。degit で取ると、symlink が degit のキャッシュを指す絶対パスに書き換わって壊れた (2026-09-27、degit 3.10.0) | 却下     |
| `CLAUDE.md` を置かず、Claude Code に `AGENTS.md` を直に読ませる | 直に読むのは Claude Code 2.1.277 から。作業するディレクトリかその上に `CLAUDE.md`・`.claude/CLAUDE.md`・`CLAUDE.local.md` のどれかがあると読まない。読めないセッションもあり、memory docs はそのとき import を使うよう書く                                                                             | 却下     |

## Consequences

- 規範を足すときは、内容より先に「それが要る場面でファイルを読むか」を決める
- `CLAUDE.md` には規範を足さない。memory docs は import の下に Claude 専用の指示を足す形も示すが、Claude Code のツールの使い方だけを決める規範の置き場所は rules か `AGENTS.md` と決めている (ADR-0001)。`CLAUDE.md` に足すと置き場所が 3 つに分かれ、人の開発にも効く規範を足せば `AGENTS.md` を読むほかのエージェントに届かない
- `prepare` の `vp config` が書き換えるのは、Vite+ の印 (`<!--VITE PLUS START-->`) を持つ指示書のファイルだけで、import だけの `CLAUDE.md` は書き換えない。対話の `vp create` は、symlink でない `CLAUDE.md` を既にある指示書として見つけ、印が無いので Append か Skip かを尋ね、既定は Skip である。`vp migrate` は、`vite-plus` を依存に持つこのテンプレートでは `--full` か `--agent` を付けたときだけ尋ねる。Append を選ぶと、Vite+ の節が `AGENTS.md` と `CLAUDE.md` に重なる。symlink の `CLAUDE.md` は見つける対象から外れ、尋ねられない (vite-plus 1.7.0 の `dist/agent-*.js` の `detectExistingAgentTargetPaths`、`dist/create/bin.js`、`dist/migration/bin.js` の `collectAgentInstructionPlan`、`dist/config/bin.js`、2026-12-03 に読んだ)
- `paths` の rules に置いた規範は、一致するファイルを読み書きしない限り効かない。効いていないことはセッションの中からは見えない

## 出典

- Claude Code: Skills (`paths` は skill を有効にするファイル。"skill descriptions are loaded into context so Claude knows what's available, but full skill content only loads when invoked"、2026-12-03 に読んだ): https://code.claude.com/docs/en/skills
- Storybook「AI」(preview であること): https://storybook.js.org/docs/ai
- vite-plus 1.7.0 の指示書の扱い (`detectExistingAgentTargetPaths`、`writeAgentInstructions`、`updateExistingAgentInstructions`): https://github.com/voidzero-dev/vite-plus/tree/v1.7.0
- Claude Code: How Claude remembers your project (2026-12-03 に読んだ。"A path-scoped rule loads when Claude uses the Read, Write, or Edit tool on a matching file." / "Rules without `paths` frontmatter are loaded at launch with the same priority as `.claude/CLAUDE.md`." / 言葉で指示した AGENTS.md は Claude が開くと決めたときだけ読まれること / 「AGENTS.md」の節の、AGENTS.md を読む条件と、symlink と `@AGENTS.md` の import の比べ方): https://code.claude.com/docs/en/memory
