---
paths:
  - "src/**"
  - "pages/**"
  - "routes/**"
  - "middleware/**"
  - "crons/**"
  - "queues/**"
  - "db/**"
  - "email/**"
  - "durable-objects/**"
  - "tests/**"
---

# ディレクトリ構成方針

## コンポーネント配置

| 配置先                    | 内容                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/ui/`      | shadcn 生成コンポーネント (`vp dlx shadcn@latest add` の出力先。ADR-0011)。registry に相当が無い ui 部品は、拡張する registry のファイルの中に足す (ADR-0020)             |
| `src/components/action/`  | `ui/` を包み `action` prop で Transition 化した部品。ファイル名は包む先と同名 (ADR-0016)。ui と同じく design system component として認識し、層の規則を適用する (ADR-0011) |
| `src/components/parts/`   | ui 部品を組み合わせる自作部品。見た目の差は `docs/guides/styling-and-tokens.md`「部品の見た目を変える」の順で持つ。層の規則を適用する (ADR-0011 / ADR-0022)               |
| `src/components/screens/` | 部品を並べて画面を組む共有コンポーネント。層の規則を適用する (ADR-0011 / ADR-0022)                                                                                        |
| `src/components/`         | 上のどれでもないもの。層の規則を適用する (ADR-0011 / ADR-0022)。実例は `live-regions.tsx`                                                                                 |
| `src/features/<domain>/`  | ドメイン固有のコンポーネント。複数の画面から使うものも、1 つの画面だけで使うものも、ページ本体も置く (ADR-0055)                                                           |

- 部品として配るなら `parts/`、既存の部品を並べて画面を組むなら `screens/`。配る部品を `screens/` や直下へ置くと `componentImports` に入らず、素の要素に当てる見た目の上書きが検査から漏れる (ADR-0011)
- 一覧テーブルは `DataTable` (`parts/`) に列定義と data を渡す。列定義は `createColumnHelper` で書き、cell は名前付きの部品を参照で渡す (`docs/guides/lists-and-search.md`「cell を部品の参照で渡す理由」)
- 一覧テーブルの `DataTable` には `caption` (見た目に出さない table の名前) を渡す (`docs/guides/lists-and-search.md`「一覧テーブルを組む」)
- cell の部品が Table のメソッド (`row.getIsSelected()`、`cell.getValue()` など) で表の状態を読むなら、その部品の中で `Subscribe` する。同じ `row` / `cell` の object が渡り続け、Compiler が前の描画を使い回すとメソッドの結果が古いまま残る (`docs/guides/lists-and-search.md`「一覧テーブルを組む」)
- story は部品と同じディレクトリに `<部品>.stories.tsx` で置き、`title` を書かない。見出しはファイルパスから決まり、手で書くとファイルを動かしたときに title だけが古いパスを指す (`docs/guides/storybook.md`「story に `title` を書かない理由」)
- story を置けるのは `src/components/` 配下だけ。他へ置くと `.storybook/main.ts` の `stories` から無言で外れる (`docs/guides/storybook.md`「story を置く」)
- 1 つのファイルが複数の部品を export するとき、単独で描画できる部品は story ファイルを分ける。親を要求する部品は親の story で扱う。CSF の meta は 1 ファイルに 1 つで、まとめると別の部品の meta 配下に並ぶ (`docs/guides/storybook.md`「story を置く」)
- `cva` の variant の control は `argTypes` の `options` を手で渡し、`satisfies Record<Variant, null>` で網羅を強制する。推論に任せると選択肢が出ないか `null` が混ざり、手で写したものは型検査も lint も一致を見ない (`docs/guides/storybook.md`「`cva` の variant の `options` を手で渡す理由」)
- トークンの story に typography の階層のような class の規範を写さない。写すと片方だけが古くなり、突き合わせる検査も無い (`docs/guides/storybook.md`「story を置く」)
- story の decorator は器の形 (flex / gap) だけを持ち、余白を足さない。canvas の余白は Storybook の UI で `layout: "padded"` が付けるので、decorator で足すとその story だけが二重の余白になる (`docs/guides/storybook.md`「story の余白を decorator で足さない理由」)
- `ui/` の story から部品へ渡す `className` は layout に限る。`ui/` は lint (`no-restyle`) の適用外なのでレビューで見る (`docs/guides/storybook.md`「story を書く」)

## features と hooks と lib の境界

| 配置先                   | 内容                                                                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/features/<domain>/` | 1 つのドメインに属するもの (スキーマ / query / ページ本体 / 画面の部品 / hook / 列定義 / 定数)。1 つの画面だけで使うものも置く (`docs/guides/placement.md`「features か lib・hooks か」)                                                 |
| `src/hooks/`             | どのドメインにも属さない React 依存のカスタム hook (`use-*`) と、複数のファイルから使う React 依存の context 定義。1 つの部品のファイルだけで使う context はそのファイルに置く (`docs/guides/placement.md`「features か lib・hooks か」) |
| `src/lib/`               | ドメインに属さない汎用ロジック・型 (React 非依存) (`docs/guides/placement.md`「features か lib・hooks か」)                                                                                                                              |

- `src/features/<domain>/` の中の import は相対パスで書く。ディレクトリごと移せる形を保つ (`docs/guides/placement.md`「features か lib・hooks か」)
- ドメインの valibot の schema と、`db` と `userId` を引数で受ける query の関数は `src/features/<domain>/` に置く。DB を読む module はファイル名を `*.server.ts` にする。lint は名前で client からの import を止めるので、名前が無いと止まらない (ADR-0055)
- Worker で動くファイル (`middleware/`・`*.server.ts` など) が import する module では、DOM の API (`document`・`window` など) を使わない。その module は app の program で検査され、`vp check` が通る (`docs/guides/placement.md`「落とし穴」)
- `pages/<path>.server.ts` は `getUser()` か `requireAuth(c)` で読んだ user と `db` を query の関数へ渡すだけにする。分岐を足すと、preview を HTTP で叩く検査でしか確かめられなくなる (ADR-0055)

## Void の規約のディレクトリ

- 規約のディレクトリ (`pages/`・`routes/`・`middleware/`・`db/` など) はルートに置き、`void.config.ts` に `sourceDir` を書かない。アプリのコードは `src/` に置く (ADR-0064)
- 部品・hook・純粋関数を `pages/` の中に置かない。loader の props を受けて描くページでは、`pages/<path>.tsx` は `src/features/<domain>/` のページ本体に props を渡すだけにする。loader を持たないページは `pages/<path>.tsx` に直に書いてよい。`pages/` の下はページの木として丸ごと読まれる (`docs/guides/placement.md`「Void の規約のディレクトリと `src/` を分ける」)
- 規約のディレクトリを足したら、`scripts/lib/void-source-dirs.ts` の一覧と、その docstring が挙げる字面で持つ箇所にも足す。足し忘れた箇所は、そのディレクトリのコードだけが検査から無言で外れる (`docs/guides/placement.md`「Void の規約のディレクトリと `src/` を分ける」)

## テストとスクリプトの配置

テスト専用ヘルパーは 2 段に置く。同じ locator を 2 つのテストで書き分けると、ラベル変更で片方だけ落ちる (`docs/guides/placement.md`「部品専用のテスト helper を置く」)。

| 対象                                         | 置き場所                                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| ドメインを跨ぐもの (render の型、a11y、mock) | `src/test/<役割>/`。役割は下の表 (`docs/guides/placement.md`「`src/test/` に helper を置く」)                                      |
| 特定の部品の locator や fixture              | 部品と同じディレクトリの `<部品>.test-helpers.ts` (`docs/guides/placement.md`「部品専用のテスト helper を置く」)                   |
| story だけが使うロジック                     | story と同じディレクトリの `<名前>.story-helpers.ts`。`src/lib/` に置くと出荷されうる (`docs/guides/storybook.md`「story を置く」) |

| `src/test/` のディレクトリ | 入れるもの                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/test/browser/`        | browser project の実行環境を組むもの。config と setup が読む定数もここに置く (`docs/guides/placement.md`「`src/test/` に helper を置く」) |
| `src/test/assert/`         | テスト本文が呼ぶ assert と実測、その引数の型 (`docs/guides/placement.md`「`src/test/` に helper を置く」)                                 |
| `src/test/a11y/`           | axe の実行と結果の整形 (`docs/guides/placement.md`「`src/test/` に helper を置く」)                                                       |
| `src/test/app/`            | アプリの依存 (router・mock・action) をテスト用に作る足場 (`docs/guides/placement.md`「`src/test/` に helper を置く」)                     |

- `src/test/` の helper は上の表のディレクトリに置き、直下に置かない (`docs/guides/placement.md`「`src/test/` の helper を何を作るかで分ける理由」)
- helper を持たず、全 project に効く実行環境が効いていることだけを確かめるテストは、`src/test/` の直下に置く (`test-time-zone.tz.test.ts`)。表の役割は helper が何を作るかで分けていて、テストだけのディレクトリは作らない (`docs/guides/placement.md`「`src/test/` に helper を置く」)
- 付随ファイルの種別は `scripts/lib/companion-files.ts` だけが定義する。種別を足すときはそこだけを直す (`docs/guides/placement.md`「`src/components/ui/` に付随ファイルを置く」)
- helper や `src/test/` をアプリのコードから import しない。lint (`no-restricted-imports`) が止める (ADR-0008)
- story (`*.stories.*`) も `no-restricted-imports` の対象から外す。出荷される bundle に入らない (ADR-0008)
- Void の規約のディレクトリ (`pages/`・`middleware/` など) にテストと helper を置かない。`tests/` の下に規約のディレクトリの階層を写して置き (`tests/pages/layout.test.tsx`)、helper は `<名前>.test-helpers.ts(x)` と名付ける。規約のディレクトリの中に置くと、どの project にも集められない (`_` で始めても同じ)。`_` で始めない `pages/` の下のファイルは、Void がページとして読む (`docs/guides/testing/configuration.md`「テストの種別と置き場所」)
- helper のテストは helper と同じディレクトリに置く。DOM が要るものは `*.test.tsx` (browser project)、純粋なものは `*.test.ts` (unit project) にする (`docs/guides/placement.md`「`src/test/` に helper を置く」)

## shadcn コンポーネント導入時のチェック

`src/components/ui/` に部品を足したら、最初のコミット前に次を済ませる。足した部品を変えたときも、最初のコミットの前に 2 を確かめる (`docs/guides/registry.md`「部品を足す」):

1. 生成時 baseline を `docs/registry-baseline/<name>.tsx` に取る (新規追加時と `--overwrite` 再生成時)。手順は `docs/guides/registry.md`「baseline を取り直して取り込む」
2. baseline との diff が台帳 `docs/registry-deviations.md` と 1:1 であることを確かめる。上流の形を保つ違反だけ行単位で抑制し、台帳へ記録する (ADR-0020)
3. コード側の理由コメントは、ADR と台帳だけでは実装者が誤る落とし穴に限る。`oxlint-disable` の `--` には、そのルールを抑制してよい理由を書く (`docs/guides/registry.md`「部品を足す」)
4. 未使用での先行導入 (vendor preset) は許容する。chore コミットとして記録する (`docs/guides/registry.md`「部品を足す」)
5. story を書く。消費側からの import が 0 件でも書く。書かないと a11y 検査が一度も当たらない (`docs/guides/storybook.md`「story を置く」)
