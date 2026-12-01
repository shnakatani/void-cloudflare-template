import { useRouter } from "@void/react";
import { auth } from "void/client";

import { ActionButton } from "@/components/action/button";
import { toastMutationError } from "@/lib/mutation-error";
import { visitInAction } from "@/lib/visit-in-action";

import { LOGIN_PATH } from "./access";

export function LogoutButton() {
  const router = useRouter();
  async function logout() {
    // reject (fetch の失敗) も toast に出す。この部品は root の layout の header にあって error boundary の外にあり、
    // Action が reject すると React が root ごと外して画面が白くなる (ADR-0050)
    const result = await auth.signOut().catch((error: unknown) => {
      toastMutationError(error);
      return null;
    });
    if (result === null) return;
    if (result.error) {
      toastMutationError(result.error);
      return;
    }
    await visitInAction(router, LOGIN_PATH);
  }
  return (
    <ActionButton variant="outline" action={logout}>
      ログアウト
    </ActionButton>
  );
}
