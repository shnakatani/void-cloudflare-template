import { defineMiddleware } from "void";
import { getUser, requireAuth } from "void/auth";

import { authGuard, pathAccess } from "@/features/auth/access";
import type { AppShared } from "@/features/auth/shared";

declare module "void" {
  interface CloudContextVariables {
    shared: AppShared;
  }
}

/**
 * 保護する path の未ログインの要求の redirect と 401、全ページへの user。守るページごとに middleware を渡すと渡し忘れたページが
 * 開くので、守る処理を global の middleware の 1 か所に置く (docs/guides/auth.md「page の loader に middleware を渡さない理由」)
 */
export default defineMiddleware(async (c, next) => {
  const user = getUser();
  const guard = authGuard(pathAccess(c.req.path), user !== null, c.req.method);
  switch (guard.kind) {
    case "require-user-or-redirect":
      // 未ログインの GET・HEAD を 302 で送る (Void の docs「Auth API」の requireAuth の throwRedirect)
      requireAuth(c, { throwRedirect: guard.path });
      break;
    case "require-user":
      // 未ログインなら 401。書き込みの要求は redirect しない (ADR-0053)
      requireAuth(c);
      break;
    case "redirect":
      // middleware の c.redirect は request の query を足さない (Void の docs「Redirects」)
      return c.redirect(guard.path);
    case "pass":
      break;
    default: {
      const unhandled: never = guard;
      throw new Error(`unhandled AuthGuard: ${JSON.stringify(unhandled)}`);
    }
  }
  c.set("shared", {
    auth: { user: user && { id: user.id, email: user.email, name: user.name } },
  });
  await next();
});
