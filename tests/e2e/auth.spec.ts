import { expect, test } from "@playwright/test";
import { signInTestUser } from "./session";

test("未登入會導向登入頁並保留原路徑", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/login?next=%2Fdashboard");
  await expect(page.getByRole("button", { name: "使用 Google 登入" })).toBeVisible();
});

test("Google 按鈕以 PKCE 登入並帶上返回網址", async ({ page, baseURL }) => {
  await page.route("**/auth/v1/authorize**", (route) =>
    route.fulfill({ contentType: "text/html", body: "stub" }),
  );
  await page.goto("/login?next=%2Fdashboard");
  const requested = page.waitForRequest("**/auth/v1/authorize**");
  await page.getByRole("button", { name: "使用 Google 登入" }).click();
  const params = new URL((await requested).url()).searchParams;
  expect(params.get("provider")).toBe("google");
  expect(params.get("code_challenge")).toBeTruthy();
  expect(params.get("redirect_to")).toBe(`${baseURL}/auth/callback?next=%2Fdashboard`);
});

test("登入後可進入受保護頁面，登出後不行", async ({ page, context, baseURL }) => {
  const { email } = await signInTestUser(context, baseURL!);

  await page.goto("/login?next=%2Fdashboard");
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByText(email)).toBeVisible();

  await page.getByRole("button", { name: "登出" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("拒絕內容遭竄改的 session", async ({ page, context, baseURL }) => {
  const { session, cookieName } = await signInTestUser(context, baseURL!);
  const [header, payload, signature] = session.access_token.split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  claims.sub = "00000000-0000-4000-8000-000000000000";
  claims.email = "forged@example.com";
  const forged = {
    ...session,
    access_token: [
      header,
      Buffer.from(JSON.stringify(claims)).toString("base64url"),
      signature,
    ].join("."),
    refresh_token: "forged",
    user: { ...session.user, id: claims.sub, email: claims.email },
  };
  const useSession = async (value: object) => {
    const encoded = "base64-" + Buffer.from(JSON.stringify(value)).toString("base64url");
    const chunks = encoded.match(/.{1,3000}/g)!;
    await context.clearCookies();
    await context.addCookies(
      chunks.map((chunk, i) => ({
        name: chunks.length === 1 ? cookieName : `${cookieName}.${i}`,
        value: chunk,
        url: baseURL!,
      })),
    );
  };

  // 對照組：同樣格式、未竄改的 session 可以登入
  await useSession(session);
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/dashboard");

  await useSession(forged);
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/login?next=%2Fdashboard");
});

test("返回網址不會導向站外", async ({ page, context, request, baseURL }) => {
  const callback = await request.get("/auth/callback?code=bad&next=//evil.example", {
    maxRedirects: 0,
  });
  expect(callback.status()).toBe(303);
  expect(callback.headers().location).toBe("/auth/error?next=%2Fdashboard");

  await signInTestUser(context, baseURL!);
  await page.goto("/login?next=//evil.example");
  await expect(page).toHaveURL("/dashboard");
});

test("不能用 GET 登出", async ({ request }) => {
  expect((await request.get("/auth/signout")).status()).toBe(405);
});

test("360 px 寬度沒有水平捲動", async ({ page, context, baseURL }) => {
  const expectNoOverflow = async (path: string) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  };
  for (const path of ["/", "/login", "/auth/error"]) await expectNoOverflow(path);
  await signInTestUser(context, baseURL!);
  await expectNoOverflow("/dashboard");
});
