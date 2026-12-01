import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { deferMock } from "@/test/app/defer-mock";
import { createFakeRouter, VoidRouterProvider } from "@/test/app/void-router";
import { expectAbsent } from "@/test/assert/absent";
import { expectText } from "@/test/assert/screen-assertions";

import { APP_ERROR_MESSAGE, AppError, AppErrorBoundary } from "./app-error";

/** `failing` が真の間、描画中に throw するページ。器の外から失敗を止められる */
function createFailingPage() {
  const state = { failing: true };
  function Page() {
    if (state.failing) {
      throw new Error("描画の失敗");
    }
    return <h1>ページの中身</h1>;
  }
  return { state, Page };
}

async function renderBoundary(router = createFakeRouter("/")) {
  // React は境界が受けた例外を console.error に出す。期待した throw なので出力を抑える
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { state, Page } = createFailingPage();
  const screen = await render(
    <VoidRouterProvider router={router}>
      <AppErrorBoundary>
        <Page />
      </AppErrorBoundary>
    </VoidRouterProvider>,
  );
  return { screen, state, router };
}

/**
 * screens/ は story のカタログの対象外で、見え方は実画面で見る (docs/guides/storybook.md「カタログと play の範囲」)。
 * 寸法と色は並べた部品 (`FullScreenNotice`) が持ち、ここでは表示の内容と再試行を見る
 */
describe("AppError", () => {
  it("失敗の見出しを h1 に描き、例外の文言を出さずに次の一手だけを示す", async () => {
    const screen = await render(
      <AppError
        error={new Error("削除対象のノートが見つかりません: id=42")}
        onRetry={() => Promise.resolve()}
      />,
    );

    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました", level: 1 }))
      .toBeVisible();
    await expectText(screen, APP_ERROR_MESSAGE);
    await expectAbsent(screen.getByText("削除対象のノートが見つかりません", { exact: false }));
  });

  it("出している間は title の前に「エラー: 」を付け、外れたら戻す", async () => {
    const previous = document.title;
    onTestFinished(() => {
      document.title = previous;
    });
    document.title = "ノート — アプリ";
    const screen = await render(
      <AppError error={new Error("x")} onRetry={() => Promise.resolve()} />,
    );
    await expect.poll(() => document.title).toBe("エラー: ノート — アプリ");

    await screen.unmount();

    expect(document.title).toBe("ノート — アプリ");
  });

  it("error が変わったら、そのときの title の前に付け直す", async () => {
    const previous = document.title;
    onTestFinished(() => {
      document.title = previous;
    });
    document.title = "ノート — アプリ";
    const screen = await render(
      <AppError error={new Error("a")} onRetry={() => Promise.resolve()} />,
    );
    await expect.poll(() => document.title).toBe("エラー: ノート — アプリ");

    // 遷移の先でも失敗すると、Void が title を書き換えてからこの部品が次の error を受ける
    document.title = "設定 — アプリ";
    await screen.rerender(<AppError error={new Error("b")} onRetry={() => Promise.resolve()} />);

    await expect.poll(() => document.title).toBe("エラー: 設定 — アプリ");
  });

  it("出た時点で focus が無ければ、見出しへ移す", async () => {
    const screen = await render(
      <AppError error={new Error("x")} onRetry={() => Promise.resolve()} />,
    );

    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました", level: 1 }))
      .toHaveFocus();
  });

  it("再試行が決着するまで押せず、再クリックでは onRetry を呼ばない。決着したら押せる", async () => {
    const pending = Promise.withResolvers<undefined>();
    const onRetry = vi.fn(() => pending.promise);
    const screen = await render(<AppError error={new Error("x")} onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "再試行" });

    await button.click();
    await expect.element(button).toBeDisabled();
    await expect.element(button).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onRetry).toHaveBeenCalledOnce();
    pending.resolve(undefined);
    await expect.element(button).toBeEnabled();
  });

  it("再試行が reject しても、error に残して押せる状態に戻す", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("再試行の失敗");
    const screen = await render(
      <AppError error={new Error("x")} onRetry={() => Promise.reject(failure)} />,
    );
    const button = screen.getByRole("button", { name: "再試行" });

    await button.click();

    await expect.element(button).toBeEnabled();
    expect(consoleError).toHaveBeenCalledWith("[AppError] 再試行が失敗した", { error: failure });
  });
});

describe("AppErrorBoundary", () => {
  it("子が描画中に throw すると、全画面のエラー表示に置き換える", async () => {
    const { screen } = await renderBoundary();

    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました", level: 1 }))
      .toBeVisible();
    await expectAbsent(screen.getByText("描画の失敗", { exact: false }));
  });

  it("再試行で、クロスフェードにせず page data で決着する router.refresh を呼び、再読み込みが終わってから子を描き直す", async () => {
    const { screen, state, router } = await renderBoundary();
    const refresh = vi.spyOn(router, "refresh");
    const reload = deferMock(refresh);
    state.failing = false;

    await screen.getByRole("button", { name: "再試行" }).click();

    // resolveOn を外すと、本物の router では Action と commit が互いを待って止まる。偽の router は commit を通らない。
    // viewTransition: false は、読み直した props と境界の戻しを同じ commit に乗せる順序も支える (app-error.tsx の retry)
    expect(refresh).toHaveBeenCalledExactlyOnceWith({ viewTransition: false, resolveOn: "data" });
    // 再読み込みの前に描き直すと、古い props のまま同じ失敗を繰り返す
    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました" }))
      .toBeVisible();
    reload.resolve(undefined);
    await expect.element(screen.getByRole("heading", { name: "ページの中身" })).toBeVisible();
  });

  it("再試行が成功したら、描き直した見出しへ focus を移す", async () => {
    const { screen, state } = await renderBoundary();
    state.failing = false;

    await screen.getByRole("button", { name: "再試行" }).click();

    await expect.element(screen.getByRole("heading", { name: "ページの中身" })).toHaveFocus();
  });

  it("再試行のあとも失敗したら、失敗の見出しへ focus を移し、再試行をまた押せる", async () => {
    const { screen } = await renderBoundary();

    await screen.getByRole("button", { name: "再試行" }).click();

    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました", level: 1 }))
      .toHaveFocus();
    await expect.element(screen.getByRole("button", { name: "再試行" })).toBeEnabled();
  });

  it("再読み込みが失敗しても子を描き直し、失敗を warn に残す", async () => {
    const { screen, state, router } = await renderBoundary();
    const reload = deferMock(vi.spyOn(router, "refresh"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.failing = false;
    const failure = new Error("再読み込みの失敗");

    await screen.getByRole("button", { name: "再試行" }).click();
    reload.reject(failure);

    await expect.element(screen.getByRole("heading", { name: "ページの中身" })).toBeVisible();
    expect(warn).toHaveBeenCalledWith("[AppErrorBoundary] 再読み込みに失敗した", {
      error: failure,
    });
  });

  it("別のページへ遷移すると境界が戻り、遷移先を描く", async () => {
    const { screen, state, router } = await renderBoundary(createFakeRouter("/a"));
    await expect
      .element(screen.getByRole("heading", { name: "エラーが発生しました" }))
      .toBeVisible();
    state.failing = false;

    router.navigate("/b");

    await expect.element(screen.getByRole("heading", { name: "ページの中身" })).toBeVisible();
  });
});
