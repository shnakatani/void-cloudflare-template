import { describe, expect, it } from "vite-plus/test";

import {
  type AuthGuard,
  authGuard,
  HOME_PATH,
  LOGIN_PATH,
  pathAccess,
  type PathAccess,
} from "./access";

describe("pathAccess", () => {
  it.each<[string, PathAccess]>([
    ["/", "protected"],
    ["/login", "guest-only"],
    ["/login/", "guest-only"],
    ["/signup", "guest-only"],
    ["/loginx", "public"],
    ["/notes", "protected"],
    ["/notes/1", "protected"],
    ["/notesx", "public"],
    ["/api/auth/sign-in/email", "public"],
    ["/robots.txt", "public"],
    ["/__void/inbox", "public"],
  ])("%s は %s", (pathname, expected) => {
    expect(pathAccess(pathname)).toBe(expected);
  });
});

describe("authGuard", () => {
  const login: AuthGuard = { kind: "require-user-or-redirect", path: LOGIN_PATH };
  const home: AuthGuard = { kind: "redirect", path: HOME_PATH };
  const pass: AuthGuard = { kind: "pass" };
  const requireUser: AuthGuard = { kind: "require-user" };

  it.each<[PathAccess, boolean, AuthGuard]>([
    ["protected", false, login],
    ["protected", true, login],
    ["guest-only", false, pass],
    ["guest-only", true, home],
    ["public", false, pass],
    ["public", true, pass],
  ])("GET の %s でログイン %s なら %o", (access, signedIn, expected) => {
    expect(authGuard(access, signedIn, "GET")).toEqual(expected);
  });

  it.each<[string, AuthGuard]>([
    ["GET", login],
    ["HEAD", login],
    ["POST", requireUser],
    ["PUT", requireUser],
    ["PATCH", requireUser],
    ["DELETE", requireUser],
    ["OPTIONS", pass],
  ])("未ログインの protected への %s は %o", (method, expected) => {
    expect(authGuard("protected", false, method)).toEqual(expected);
  });

  it("ログイン済みの protected への POST も user を求める", () => {
    expect(authGuard("protected", true, "POST")).toEqual(requireUser);
  });

  it.each<[PathAccess, boolean]>([
    ["guest-only", false],
    ["guest-only", true],
    ["public", false],
  ])("%s でログイン %s の POST は通す", (access, signedIn) => {
    expect(authGuard(access, signedIn, "POST")).toEqual(pass);
  });

  it("ログイン済みの guest-only への HEAD は / へ送る", () => {
    expect(authGuard("guest-only", true, "HEAD")).toEqual(home);
  });
});
