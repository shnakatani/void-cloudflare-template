import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { auth } from "void/client";

import { Toaster } from "@/components/ui/toast";
import { MUTATION_ERROR_FALLBACK_MESSAGE } from "@/lib/mutation-error";
import { createFakeRouter, VoidRouterProvider } from "@/test/app/void-router";

import { LogoutButton } from "./logout-button";

vi.mock("void/client", () => ({ auth: { signOut: vi.fn() } }));

async function renderLogoutButton() {
  const router = createFakeRouter("/");
  const screen = await render(
    <VoidRouterProvider router={router}>
      <LogoutButton />
      <Toaster />
    </VoidRouterProvider>,
  );
  return { screen, router };
}

describe("LogoutButton", () => {
  it("ログアウトできたら、page data の時点で決着する visit でログインの画面へ遷移する", async () => {
    vi.mocked(auth.signOut).mockResolvedValue({ data: { success: true }, error: null });
    const { screen, router } = await renderLogoutButton();
    await screen.getByRole("button", { name: "ログアウト" }).click();
    await expect
      .poll(() => router.visits)
      .toEqual([{ url: "/login", options: { resolveOn: "data" } }]);
  });

  it("Better Auth の呼び出しが reject したら toast に出し、遷移しない", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(auth.signOut).mockRejectedValue(new TypeError("Failed to fetch"));
    const { screen, router } = await renderLogoutButton();
    await screen.getByRole("button", { name: "ログアウト" }).click();
    await expect.element(page.getByText(MUTATION_ERROR_FALLBACK_MESSAGE)).toBeVisible();
    expect(router.visits).toEqual([]);
  });
});
