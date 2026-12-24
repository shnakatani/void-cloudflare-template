# ADR-0039: story とブラウザテストはアプリと同じく StrictMode の下で描く

- Status: Accepted
- Date: 2026-12-24
- 関連: ADR-0037 (テストの設定の置き場所)

## Context

この ADR は、story とブラウザテストで部品を StrictMode の下で描くかを決める。StrictMode なしで描くと、描画中の副作用 (描画のたびに出る `console.warn` など) がテストを通り抜ける。

アプリは StrictMode の下で動く。2026-11-01 時点 (`@void/react` 1.4.0) の記録では、Void は client の入り口を `<StrictMode>` で包まず、包む設定も無かった (`runtime/pages-client.ts` の `startReactPages` は、`hydrateRoot(appEl, app)` か `createRoot(appEl).render(app)` を option 無しで呼んでいた。入り口を生成する同じ版の `plugin-pages.ts` の `generateClientEntry` が `startReactPages` に渡す option も、`components`・`layoutTree`・`routeMeta`・`matchRoute`・`staticPageData`・`staticPageDataFastPath`・`viewTransitions`・`prefetchHoverDelay`・`prefetchDefaultCacheFor` で、StrictMode の指定は無かった。`@void/react` の `src` に `StrictMode` は出てこず、2026-11-24 に `node_modules/@void/react` (1.11.0 の `dist`) を grep しても出てこなかった)。そのためアプリの StrictMode は `pages/layout.tsx` が layout の中身を包んで担う。React は tree の一部だけを包める (React docs「StrictMode」の「Enabling Strict Mode for a part of the app」)ので、包めるのは layout とその下のページまでである。この記録の版では、layout の外にある Void の `App` と `RouteResource` には効かず、root で包んだ場合と違って mount 直後の effect の付け直しも起きなかった。StrictMode は開発時に部品の描画を 2 回走らせ、mount 直後の effect を 1 度外して付け直す。描画が純粋でない部品や、cleanup の無い effect をここで見つける仕組みである (React docs「StrictMode」)。ただし effect の付け直しは、StrictMode が root にあるときだけ起きる。React docs「StrictMode」の「Enabling Strict Mode for a part of the app」は "if `<StrictMode>` is not enabled at the root of the app, it will not re-run Effects an extra time on initial mount" と書く。

StrictMode なしで描くと、アプリの開発時には 2 回になる描画中の副作用が、story とブラウザテストでは 1 回に見える。2026-10-04 に、StrictMode を外したうえで `src/components/parts/form-fields.tsx` の部品の `console.warn` を描画中に出す実装に変えると、warn の回数を 1 回と確かめる story は通った。

StrictMode で描くかを決める口は、次のとおり。story の口は 2026-12-24 に Storybook 11.0.7 で、ブラウザテストの口は 2026-10-04 に vitest-browser-react 2.3.0 で確かめた。

| 口                                                                   | 届く経路                                                                                                                                                                                                                                                                  | StrictMode の位置                                                                                                             | 描画と mount 直後の `useEffect`                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `.storybook/main.ts` の `framework.options.strictMode`               | Storybook の画面と vitest 経由の story。Storybook docs「Frameworks」の options 表が React の口として載せる。画面では builder-vite が iframe の HTML に、vitest では addon-vitest の plugin がテストの HTML に `FRAMEWORK_OPTIONS` を書き、`@storybook/react` がそれを読む | root。`@storybook/react` が root に描く要素を `<StrictMode>` で包む (`renderToCanvas.tsx`)                                    | 描画 2 回、effect は setup → cleanup → setup (vitest 経由の story で数えた)             |
| `.storybook/preview.tsx` の decorator                                | Storybook の画面と vitest 経由の story                                                                                                                                                                                                                                    | root ではない。`@storybook/react` は decorator を重ねた story を 1 つの部品として root に描くので、decorator は部品の中で包む | 描画 2 回、effect は setup だけ (2026-10-04 に Storybook 10.6.0 で、両方の経路で数えた) |
| `configure({ reactStrictMode: true })` (`vitest-browser-react/pure`) | ブラウザテストの `render`、`rerender`、`renderHook`。既定は無効                                                                                                                                                                                                           | root。`root.render()` に渡す要素を `<StrictMode>` で包む (`src/pure.tsx`)                                                     | 描画 2 回、effect は setup → cleanup → setup                                            |

Testing Library も同じ理由で、`wrapper` の中の StrictMode では React 19 の mount 直後の effect が二重にならないとして、root で包む `reactStrictMode` を `render` の option に足した (testing-library/react-testing-library#1390)。

## Decision

**story とブラウザテストは、アプリと同じく StrictMode の下で描く。story は `.storybook/main.ts` の `framework.options.strictMode` を有効にし、ブラウザテストは `src/test/browser/browser-setup.tsx` で `vitest-browser-react` の `configure({ reactStrictMode: true })` を呼ぶ。**

- アプリは `pages/layout.tsx` が `<StrictMode>` で layout の中身を包む。Context の記録では、Void は入り口を `<StrictMode>` で包んでいなかった。その前提では、外す・移すとアプリの開発時の検査が無言で消える。layout の外の Void の `App` と `RouteResource` は対象外である
- 置き場所は `docs/guides/testing/configuration.md`「StrictMode の下で描く」にある

| 案                                                                                                    | 評価                                                                                                                                                                                                          | 採否     |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| story は main.ts の `framework.options.strictMode`、ブラウザテストは `configure` で StrictMode にする | どちらも公式の口で、Storybook の画面・vitest 経由の story・ブラウザテストの 3 経路とも root から包む。描画の 2 回と、mount 直後の effect の付け直しが、アプリの開発時と揃う                                   | **採用** |
| story は preview の decorator で StrictMode にする                                                    | 3 経路で描画は 2 回走る。decorator は story の部品の中で包むので、mount 直後の effect が付け直されず、cleanup の欠けた effect が story を通り抜ける。decorator の並び順にも気を配ることになる                 | 却下     |
| 回数を確かめる story やテストにだけ `<StrictMode>` を足す                                             | 書いた所しか見ない。描画が純粋でないことは、どの部品のどの story で表に出るか前もって分からない                                                                                                               | 却下     |
| 親の state を変えて部品を描き直す専用の story を組む                                                  | 部品が読む値を変えずに描き直させることはできるが、Storybook の慣習ではない自前の仕組みで、部品ごとに組むことになる。StrictMode は React が描画の純粋さを確かめるために用意した仕組みで、全 story に一度に効く | 却下     |
| StrictMode なしのまま描く                                                                             | アプリの開発時と描き方が違い、描画中の副作用がテストを通り抜ける                                                                                                                                              | 却下     |

## Consequences

- 描画中の副作用が回数の検証で落ちる。2026-10-04 に、warn を描画中に出す実装で `CheckboxValidatorsWarn` の story が「2 回呼ばれた」で落ち、`useEffect` の実装では通ることを確かめた。React は 18 から 2 回目の描画の `console` を抑えない (React docs「React 18 Upgrade Guide」の「No suppression of console logs」)
- cleanup の欠けた effect は、付け直しで壊れる形なら story でもブラウザテストでも表に出る
- vitest 経由の story に `strictMode` が届くのは、addon-vitest の plugin が `FRAMEWORK_OPTIONS` を渡すためである。渡らなくなっても story は通るので、addon-vitest を上げたときに確かめる (`docs/guides/dependencies-and-toolchain.md`「依存を上げたときに見直すもの」)

## 出典

- StrictMode が開発時に描画と effect を 2 回走らせ、root にないときは mount 直後の effect を付け直さないこと (React docs「StrictMode」): https://react.dev/reference/react/StrictMode
- React 18 から 2 回目の描画の `console` を抑えないこと (React docs「React 18 Upgrade Guide」): https://react.dev/blog/2022/03/08/react-18-upgrade-guide
- `wrapper` の中の StrictMode では React 19 の mount 直後の effect が二重にならないこと (testing-library/react-testing-library#1390)
- main.ts の `framework.options.strictMode` が React の公式の口であること (Storybook docs「Frameworks」の options 表): https://storybook.js.org/docs/configure/integration/frameworks
- `@storybook/react` が `FRAMEWORK_OPTIONS.strictMode` で、root に描く要素を包むこと (Storybook 11.0.7 の `renderToCanvas.tsx`): https://github.com/storybookjs/storybook/blob/v11.0.7/code/renderers/react/src/renderToCanvas.tsx
- builder-vite が `FRAMEWORK_OPTIONS` を iframe の HTML に書くこと (Storybook 11.0.7 の `transform-iframe-html.ts`): https://github.com/storybookjs/storybook/blob/v11.0.7/code/builders/builder-vite/src/transform-iframe-html.ts
- addon-vitest の vitest plugin が `FRAMEWORK_OPTIONS` をテストの HTML に書くこと (storybookjs/storybook#36716、Storybook 11.0.7 の `vitest-plugin/index.ts`): https://github.com/storybookjs/storybook/blob/v11.0.7/code/addons/vitest/src/vitest-plugin/index.ts
- `vitest-browser-react` の `configure` と `reactStrictMode` (2.3.0 の README と `src/pure.tsx`): https://github.com/vitest-dev/vitest-browser-react/blob/v2.3.0/README.md 、 https://github.com/vitest-dev/vitest-browser-react/blob/v2.3.0/src/pure.tsx
