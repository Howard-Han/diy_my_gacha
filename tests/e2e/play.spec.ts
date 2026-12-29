import { type Browser, expect, type Page, test } from "@playwright/test";
import { dataApi, signInTestUser } from "./session";

type Prize = { name: string; quantity: number; is_consolation?: boolean };

/** 建立者登入並發布一台轉蛋機 */
async function publish(browser: Browser, baseURL: string, prizes: Prize[], settings: object = {}) {
  const context = await browser.newContext();
  const { session } = await signInTestUser(context, baseURL);
  const api = dataApi(session.access_token);
  const must = <T>({ data, error }: { data: T; error: unknown }) => {
    if (error) throw error;
    return data;
  };
  const machine = must(await api.from("machines").insert({
    title: "部門尾牙", ends_at: new Date(Date.now() + 86_400_000).toISOString(), ...settings,
  }).select("id").single())!;
  const id: string = machine.id;
  must(await api.from("prizes").insert(prizes.map((prize, sort_order) => ({
    machine_id: id, sort_order, is_consolation: false, ...prize,
  }))));
  must(await api.rpc("publish_machine", { p_machine_id: id }));
  const scanUrl = async (force = false) => {
    const rows = must(await api.rpc("get_or_rotate_token", { p_machine_id: id, p_force: force }));
    return `/j/${rows[0].token}?openExternalBrowser=1`;
  };
  const setStatus = async (status: string) =>
    must(await api.rpc("set_machine_status", { p_machine_id: id, p_status: status }));
  return { id, context, scanUrl, setStatus };
}

async function join(page: Page, url: string, name = "小明") {
  await page.goto(url);
  await expect(page).toHaveURL("/join");
  await page.getByLabel("你的顯示名稱").fill(name);
  await page.getByRole("button", { name: "加入活動" }).click();
  await expect(page).toHaveURL(/\/play\/[0-9a-f-]+$/);
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const spin = (page: Page) => page.getByRole("button", { name: "轉", exact: true });
const result = (page: Page) => page.getByTestId("result");
const chances = (page: Page, left: number) => page.getByText(new RegExp(`還有 ${left} 次機會`));

test("掃碼後在登入途中換 QR 仍可加入；舊 QR 失效", async ({ page, context, browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 2 }]);
  const owner = await machine.context.newPage();
  await owner.goto(`/machines/${machine.id}/qr`);
  const qr = owner.getByRole("img", { name: "加入活動的 QR code" });
  await expect(owner.getByRole("timer")).toHaveText(/^(10:00|9:\d\d)$/);
  const oldUrl = (await qr.getAttribute("data-url"))!;
  expect(oldUrl).toMatch(/\/j\/[\w-]{32}\?openExternalBrowser=1$/);
  await noOverflow(owner);

  await page.goto(oldUrl);
  await expect(page).toHaveURL("/login?next=%2Fjoin");
  const pass = (await context.cookies(`${baseURL}/join`)).find(({ name }) => name === "entry_pass");
  expect(pass).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });

  await owner.getByRole("button", { name: "立即更換" }).click();
  await expect(qr).not.toHaveAttribute("data-url", oldUrl);
  const newUrl = (await qr.getAttribute("data-url"))!;

  await signInTestUser(context, baseURL!);
  await page.goto("/login?next=%2Fjoin");
  await expect(page).toHaveURL("/join");
  await expect(page.getByRole("heading", { name: "部門尾牙" })).toBeVisible();
  await expect(page.getByText("建立者會看到你的顯示名稱、Google 信箱和抽獎結果。")).toBeVisible();
  await noOverflow(page);
  await page.getByLabel("你的顯示名稱").fill("   ");
  await page.getByRole("button", { name: "加入活動" }).click();
  await expect(page.getByText("請輸入 1 到 30 個字的名稱。")).toBeVisible();
  await page.getByLabel("你的顯示名稱").fill("小明");
  await page.getByRole("button", { name: "加入活動" }).click();
  await expect(page).toHaveURL(`/play/${machine.id}`);
  await expect(chances(page, 1)).toBeVisible();

  // 已加入的人掃新 QR 會直接回到抽獎頁
  await page.goto(newUrl);
  await expect(page).toHaveURL(`/play/${machine.id}`);

  await page.goto(oldUrl);
  await expect(page.getByRole("heading", { name: "這個 QR code 已經失效" })).toBeVisible();
  await machine.context.close();
});

test("抽獎、重新整理、清除 cookie 重登、換裝置，結果與次數不變", async ({ page, context, browser, baseURL }) => {
  const machine = await publish(browser, baseURL!,
    [{ name: "吹風機", quantity: 3 }, { name: "銘謝惠顧", quantity: 1, is_consolation: true }],
    { draws_per_person: 2 });
  const account = await signInTestUser(context, baseURL!);
  await join(page, await machine.scanUrl());
  await expect(page.getByText("75%")).toBeVisible();
  await expect(page.getByText("還沒有抽獎紀錄。")).toBeVisible();

  await spin(page).click();
  await expect(page.getByRole("button", { name: "跳過動畫" })).toBeVisible();
  // 動畫結束前不洩漏結果
  await expect(chances(page, 2)).toBeVisible();
  await page.getByRole("button", { name: "跳過動畫" }).click();
  await expect(result(page)).toBeVisible();
  await expect(chances(page, 1)).toBeVisible();
  await noOverflow(page);

  await page.getByRole("button", { name: "再轉一次" }).click();
  await expect(page.getByText("你的次數用完了")).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole("button", { name: /^(轉|再轉一次)$/ })).toHaveCount(0);

  const mine = (target: Page) => target.getByRole("region", { name: "我的結果" }).getByRole("listitem");
  await page.reload();
  await expect(mine(page)).toHaveCount(2);
  const results = await mine(page).allInnerTexts();

  await context.clearCookies();
  await page.goto(`/play/${machine.id}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await signInTestUser(context, baseURL!, account);
  await page.goto(`/play/${machine.id}`);
  expect(await mine(page).allInnerTexts()).toEqual(results);
  await expect(chances(page, 0)).toBeVisible();

  const device = await browser.newContext();
  await signInTestUser(device, baseURL!, account);
  const other = await device.newPage();
  await other.goto("/my-draws");
  await expect(other.getByRole("listitem")).toHaveCount(2);
  await noOverflow(other);
  await other.getByRole("link", { name: "前往活動" }).click();
  await expect(mine(other)).toHaveCount(2);
  expect(await mine(other).allInnerTexts()).toEqual(results);

  // 其他人看不到
  const stranger = await browser.newContext();
  await signInTestUser(stranger, baseURL!);
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(`/play/${machine.id}`);
  await expect(strangerPage.getByRole("heading", { name: "你還沒加入這個活動" })).toBeVisible();
  await Promise.all([device.close(), stranger.close(), machine.context.close()]);
});

test("抽獎途中斷線：自動重試只算一次；重新整理也看得到結果", async ({ page, context, browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 9 }], { draws_per_person: 3 });
  await signInTestUser(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await join(page, await machine.scanUrl());

  // 伺服器已完成抽獎，但回應沒有送達
  const requestIds: string[] = [];
  let failures = 1;
  await page.route("**/rpc/draw_ticket", async (route) => {
    requestIds.push(route.request().postDataJSON().p_request_id);
    const response = await route.fetch();
    if (failures-- > 0) await route.abort("connectionreset");
    else await route.fulfill({ response });
  });
  await spin(page).click();
  await expect(result(page)).toBeVisible();
  await expect(chances(page, 2)).toBeVisible();
  expect(requestIds).toHaveLength(2);
  expect(new Set(requestIds).size).toBe(1);

  // 一直收不到回應：手動再試仍是同一次抽獎
  failures = 3;
  await page.getByRole("button", { name: "再轉一次" }).click();
  await expect(page.getByText("網路中斷，還沒收到結果")).toBeVisible();
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(result(page)).toBeVisible();
  await expect(chances(page, 1)).toBeVisible();
  expect(new Set(requestIds).size).toBe(2);

  failures = 3;
  await page.getByRole("button", { name: "再轉一次" }).click();
  await expect(page.getByText("網路中斷，還沒收到結果")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "我的結果" }).getByRole("listitem")).toHaveCount(3);
  await expect(chances(page, 0)).toBeVisible();
  await machine.context.close();
});

test("暫停、抽完、結束都有說明，結束後仍看得到兌獎碼", async ({ page, context, browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 1 }], { draws_per_person: 2 });
  await signInTestUser(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await join(page, await machine.scanUrl());

  // 畫面還開著時被暫停：按下後說明原因，恢復後可繼續
  await machine.setStatus("paused");
  await spin(page).click();
  await expect(page.getByText("活動暫停中")).toBeVisible();
  await machine.setStatus("active");
  await page.getByRole("button", { name: "重新整理狀態" }).click();
  await spin(page).click();
  await expect(result(page)).toBeVisible();
  await expect(page.getByText("轉蛋全部抽完了")).toBeVisible();
  const code = (await result(page).innerText()).match(/[0-9A-F]{6}/)![0];

  await machine.setStatus("ended");
  await page.reload();
  await expect(page.getByText("活動已經結束")).toBeVisible();
  await expect(page.getByText(code)).toBeVisible();

  const owner = await machine.context.newPage();
  await owner.goto(`/machines/${machine.id}/qr`);
  await expect(owner.getByText("活動已經結束，不能再加入。")).toBeVisible();
  await machine.context.close();
});

test("還沒開始時可以先加入，時間到自動開放", async ({ page, context, browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 1 }],
    { starts_at: new Date(Date.now() + 12_000).toISOString() });
  await signInTestUser(context, baseURL!);
  await join(page, await machine.scanUrl());
  await expect(page.getByText("活動還沒開始")).toBeVisible();
  await expect(spin(page)).toBeVisible({ timeout: 20_000 });
  await machine.context.close();
});

test("QR 到期時畫面自動換新，連線中斷時提醒", async ({ browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 1 }]);
  const owner = await machine.context.newPage();
  let calls = 0;
  let offline = false;
  await owner.route("**/rpc/get_or_rotate_token", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    if (offline) return route.abort();
    const response = await route.fetch();
    const [row] = await response.json();
    // 伺服器時間刻意與裝置差一天，倒數仍要正確
    const serverNow = Date.now() - 86_400_000;
    calls++;
    await route.fulfill({ response, json: [{ ...row, token: `test-token-number-${calls}`,
      server_time: new Date(serverNow).toISOString(), expires_at: new Date(serverNow + 3000).toISOString() }] });
  });
  await owner.goto(`/machines/${machine.id}/qr`);
  const qr = owner.getByRole("img", { name: "加入活動的 QR code" });
  await expect(qr).toHaveAttribute("data-url", /number-1\?/);
  await expect(owner.getByRole("timer")).toHaveText(/^0:0[0-3]$/);
  await expect(qr).toHaveAttribute("data-url", /number-2\?/, { timeout: 5000 });
  offline = true;
  await expect(owner.getByText(/連線中斷，正在重試/)).toBeVisible({ timeout: 6000 });
  await expect(qr).toBeHidden({ timeout: 5000 });
  await machine.context.close();
});

test("內建瀏覽器會先請使用者換瀏覽器", async ({ browser, baseURL }) => {
  const machine = await publish(browser, baseURL!, [{ name: "吹風機", quantity: 1 }]);
  const url = await machine.scanUrl();
  const line = await browser.newContext({
    viewport: { width: 360, height: 740 },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.8.0",
  });
  const page = await line.newPage();
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "請用 Safari 或 Chrome 開啟" })).toBeVisible();
  await expect(page.getByRole("link", { name: "用手機瀏覽器開啟" })).toHaveAttribute("href", url);
  await expect(page.getByLabel("連結")).toHaveValue(baseURL + url);
  await noOverflow(page);
  await page.getByRole("link", { name: "仍要在這裡繼續" }).click();
  await expect(page).toHaveURL("/login?next=%2Fjoin");
  await expect(page.getByText("請用手機相機重新掃描 QR code。")).toBeVisible();
  await Promise.all([line.close(), machine.context.close()]);
});

test("沒有掃碼或 QR 網址錯誤時說明下一步", async ({ page }) => {
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "入場時間過了" })).toBeVisible();
  await page.goto("/j/not-a-real-token-0000000000");
  await expect(page.getByRole("heading", { name: "這個 QR code 已經失效" })).toBeVisible();
  await page.goto("/play/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/login\?next=%2Fplay/);
});
