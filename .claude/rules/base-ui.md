---
paths:
  - "src/**/*.tsx"
  - "pages/**/*.tsx"
  - "routes/**/*.tsx"
  - "middleware/**/*.tsx"
  - "crons/**/*.tsx"
  - "queues/**/*.tsx"
  - "db/**/*.tsx"
  - "email/**/*.tsx"
  - "durable-objects/**/*.tsx"
  - "tests/**/*.tsx"
---

# Base UI コンポーネント利用ルール

## 数値入力は NumberField を使う

- `type="number"` の入力欄を新設しない。`NumberField` を使う。`type="number"` は NVDA の要素一覧で unlabeled になり、ホイールで値が無言に増減する (ADR-0021)
- テストでは `getByRole("textbox")` で取る。`spinbutton` にはならない (`docs/guides/testing/user-interactions.md`「入力部品を操作する」)

## Select: `items` prop 必須

- `Select.Root` に `items` (`Record<string, ReactNode>` か `{ value, label }[]`) を渡す。無いと `Select.Value` がトリガーに ID などの内部値を出す (`docs/guides/forms-and-inputs.md`「Select に候補を渡す」)
- 実例は `src/components/parts/form-fields.tsx` の `FormSelectField`

## Select: 候補が変わったときの自己リセットに依存しない

- 現在値が候補から消えたことを `onValueChange` の `null` 通知で検出しない。通知が来ない条件がある。値の解決は消費側で引き取る (`docs/guides/forms-and-inputs.md`「Select の値を解決する」)
- `null` や `options` に無い値を受けたら、表示を保ったまま `console.warn` に現在値と突合元を残す (`docs/guides/forms-and-inputs.md`「Select の値を解決する」)
- `FormSelectField` の `options` が描画中に変わりうるとき (query や別のフィールドから来るとき) は、値が `options` にあるかの validator を `form.AppField` に宣言する。部品は値を保持するだけで、候補から消えた値のまま送信される (`docs/guides/forms-and-inputs.md`「Select の値を解決する」)

## Combobox と ItemGroup

- `ComboboxContent` の中に `ComboboxInput` を置く構成だけ `aria-label` を渡す。外に置く構成で渡すと name prohibited の違反になる (`docs/guides/accessibility.md`「Combobox の popup に名前を与える」)
- 名前の過不足は story の axe が見る。popup を開く play を書かないと働かない (`docs/guides/accessibility.md`「Combobox の popup に名前を与える」)
- `ItemGroup` は `render={<ul />}`、子は `Item render={<li />}` と `ItemSeparator render={<li />}` で組む。既定の div のままだと空のリストとして読まれる (`docs/guides/accessibility.md`「リストの構造を組む」)
