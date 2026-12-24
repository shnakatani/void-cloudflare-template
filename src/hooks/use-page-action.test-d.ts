import { expectTypeOf } from "vite-plus/test";

import type { PageActionOptions, usePageAction } from "./use-page-action";

// params を持つ動的な segment の page が、テンプレートの pages/ にはまだ無いので、型の検査のためだけに足す
declare module "void/routes" {
  interface PageActionMap {
    "/page-action-type-test/:id": { body: { title: string }; params: { id: string } };
  }
}

type DynamicUrl = "/page-action-type-test/:id";

// 動的な page の action は、Void の action() と同じく params を型で求める。省けるなら undefined が混ざって落ちる
expectTypeOf<PageActionOptions<DynamicUrl>["params"]>().toEqualTypeOf<{ id: string }>();

// 送る値の型は、page の action の validator から決まる
expectTypeOf<ReturnType<typeof usePageAction<DynamicUrl>>["run"]>()
  .parameter(0)
  .toEqualTypeOf<{ title: string }>();
