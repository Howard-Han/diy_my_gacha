import { describe, expect, it } from "vitest";
import { DEFAULT_NEXT_PATH, loginPath, safeNextPath } from "@/lib/auth/safe-next-path";

describe("safeNextPath", () => {
  it.each([
    "/",
    "/dashboard",
    "/machines/abc/edit?tab=prizes#top",
    "/join?name=%E5%B0%8F%E6%98%8E",
  ])("保留站內路徑 %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    undefined,
    null,
    ["/dashboard", "/join"],
    "",
    "dashboard",
    "https://evil.com",
    "javascript:alert(1)",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    " //evil.com",
    "/%2Fevil.com",
    "/%5Cevil.com",
    "/%252Fevil.com",
    "/%25252525255Cevil.com",
    "/%09/evil.com",
    "/.//evil.com",
    "/x/..//evil.com",
    "/%2e//evil.com",
    "/%",
    "/" + "a".repeat(3000),
  ])("拒絕 %j", (value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_NEXT_PATH);
  });
});

it("loginPath 會編碼返回網址", () => {
  expect(loginPath("/a?b=1&c=2")).toBe("/login?next=%2Fa%3Fb%3D1%26c%3D2");
});
