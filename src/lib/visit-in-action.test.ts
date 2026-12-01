import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { loadDocument } from "./chunk-load-error";
import { visitInAction } from "./visit-in-action";

vi.mock(import("./chunk-load-error"), async (importOriginal) => ({
  ...(await importOriginal()),
  loadDocument: vi.fn(),
}));

describe("visitInAction", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolveOn: data を足して router.visit に渡し、visit の決着まで待つ", async () => {
    let settle: (value: undefined) => void = () => {};
    const visit = vi.fn(() => new Promise<undefined>((resolve) => (settle = resolve)));
    const pending = visitInAction({ visit }, "/notes", { replace: true });
    expect(visit).toHaveBeenCalledWith("/notes", { replace: true, resolveOn: "data" });
    await expect(Promise.race([pending, Promise.resolve("pending")])).resolves.toBe("pending");
    settle(undefined);
    await expect(pending).resolves.toBeUndefined();
    expect(loadDocument).not.toHaveBeenCalled();
  });

  it("visit が reject したら、reject せずに console.error へ残し、行き先の文書を開く", async () => {
    const error = new Error("pages: Missing page payload.");
    vi.stubGlobal("window", { location: { href: "http://localhost/login" } });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      visitInAction({ visit: () => Promise.reject(error) }, "/notes?q=a"),
    ).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith("[visitInAction] visit failed", {
      url: "/notes?q=a",
      error,
    });
    expect(loadDocument).toHaveBeenCalledWith({
      kind: "assign",
      url: new URL("http://localhost/notes?q=a"),
    });
  });
});
