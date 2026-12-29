import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { signInTestUser } from "./session";

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

/** datetime-local 的值，以台北時間表示 */
const taipei = (days: number) =>
  new Date(Date.now() + days * 86_400_000 + 8 * 3_600_000).toISOString().slice(0, 16);

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("建立 → 編輯 → 圖片 → 試抽 → 發布 → 複製", async ({ page, context, baseURL }) => {
  await signInTestUser(context, baseURL!);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "建立轉蛋機" }).click();
  await expect(page).toHaveURL(/\/machines\/[0-9a-f-]+\/edit$/);
  const editUrl = page.url();

  // 不完整時不能發布，並說明原因
  await page.getByRole("button", { name: "發布" }).click();
  await expect(page.getByText("請設定結束時間")).toBeVisible();
  await expect(page.getByText("至少需要一種獎項")).toBeVisible();

  await field(page, "活動名稱").fill("部門尾牙");
  await field(page, "每人可抽次數").fill("2");
  await field(page, "結束時間").fill(taipei(1));
  await page.getByRole("button", { name: "新增獎項" }).click();
  await field(page, "獎項名稱").fill("吹風機");
  await field(page, "數量").fill("3");
  await page.getByRole("button", { name: "新增銘謝惠顧" }).click();
  await field(page, "數量").nth(1).fill("8");
  await expect(page.getByText("共 11 個，依每人 2 次，最多可供 5 人抽滿")).toBeVisible();

  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#7f9df0" } }).png().toBuffer();
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: "假的.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") });
  await expect(page.getByText("只接受 JPG、PNG 或 WebP 圖片。")).toBeVisible();
  await input.setInputFiles({ name: "獎品.png", mimeType: "image/png", buffer: png });
  const image = page.locator('img[src*="prize-images"]');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(40);

  // 重新整理後內容仍在
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByText("已儲存", { exact: true })).toBeVisible();
  await page.reload();
  await expect(field(page, "活動名稱")).toHaveValue("部門尾牙");
  await expect(field(page, "數量").nth(1)).toHaveValue("8");
  await expect(image).toBeVisible();
  await noOverflow(page);

  // 試抽不呼叫伺服器
  const requests: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") requests.push(request.url()); });
  await page.getByRole("button", { name: "試抽" }).click();
  const trial = page.getByRole("dialog", { name: /試抽/ });
  await expect(trial.getByText("測試", { exact: true })).toBeVisible();
  await trial.getByRole("button", { name: "轉", exact: true }).click();
  await trial.getByRole("button", { name: "跳過動畫" }).click();
  await expect(trial.getByText(/測試結果/)).toBeVisible();
  await trial.getByRole("button", { name: "再轉一次（剩 10）" }).click();
  await expect(trial.getByRole("button", { name: "再轉一次（剩 9）" })).toBeVisible({ timeout: 4500 });
  await trial.getByRole("button", { name: "關閉" }).click();
  expect(requests).toEqual([]);

  await page.getByRole("button", { name: "發布" }).click();
  await page.getByRole("button", { name: "確定發布" }).click();
  await expect(page).toHaveURL(editUrl.replace(/edit$/, "qr"));
  await expect(page.getByRole("img", { name: "加入活動的 QR code" })).toBeVisible();
  await page.goto("/dashboard");
  const card = page.getByRole("listitem").filter({ hasText: "部門尾牙" });
  await expect(card.getByText("進行中")).toBeVisible();
  await expect(card.getByText("0／11")).toBeVisible();
  await noOverflow(page);

  // 已發布的不能再進編輯頁
  await page.goto(editUrl);
  await expect(page).toHaveURL("/dashboard");

  await page.getByRole("button", { name: "複製「部門尾牙」" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  expect(page.url()).not.toBe(editUrl);
  await expect(field(page, "獎項名稱").first()).toHaveValue("吹風機");
  await expect(field(page, "結束時間")).toHaveValue("");
  await expect(image).toBeVisible();
});

test("超過 2 MB 的照片會自動縮小後上傳", async ({ page, context, baseURL }) => {
  await signInTestUser(context, baseURL!);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "建立轉蛋機" }).click();
  await page.getByRole("button", { name: "新增獎項" }).click();

  const side = { width: 2000, height: 1500 };
  const photo = await sharp(randomBytes(side.width * side.height * 3), { raw: { ...side, channels: 3 } })
    .jpeg({ quality: 90 }).toBuffer();
  expect(photo.length).toBeGreaterThan(2 * 1024 * 1024);
  const sent = page.waitForRequest("**/api/prize-images");
  await page.locator('input[type="file"]').setInputFiles({ name: "照片.jpg", mimeType: "image/jpeg", buffer: photo });
  expect(Number((await (await sent).allHeaders())["content-length"])).toBeLessThan(2 * 1024 * 1024);
  const image = page.locator('img[src*="prize-images"]');
  await expect.poll(() => image.evaluate((element: HTMLImageElement) =>
    [element.naturalWidth, element.naturalHeight])).toEqual([800, 600]);

  const input = page.locator('input[type="file"]');
  await input.setInputFiles({ name: "壞掉.jpg", mimeType: "image/jpeg", buffer: randomBytes(3_000_000) });
  await expect(page.getByText("無法讀取這張圖片，請換一張。")).toBeVisible();
});

test("系統設定減少動態效果時，試抽直接顯示結果", async ({ page, context, baseURL }) => {
  await signInTestUser(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "建立轉蛋機" }).click();
  await page.getByRole("button", { name: "新增獎項" }).click();
  await page.getByRole("button", { name: "試抽" }).click();
  await page.getByRole("button", { name: "轉", exact: true }).click();
  await expect(page.getByText("測試結果：抽到了")).toBeVisible({ timeout: 1000 });
  await expect(page.getByRole("button", { name: "抽完了，重新裝滿" })).toBeVisible();
});

test("看不到他人的草稿，未登入不能上傳圖片", async ({ page, context, browser, baseURL, request }) => {
  await signInTestUser(context, baseURL!);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "建立轉蛋機" }).click();
  await expect(page).toHaveURL(/\/edit$/);

  const other = await browser.newContext();
  await signInTestUser(other, baseURL!);
  for (const url of [page.url(), `${baseURL}/machines/not-a-uuid/edit`]) {
    const response = await other.request.get(url);
    expect(response.status()).toBe(404);
  }
  await other.close();
  expect((await request.post("/api/prize-images", { multipart: { file: "x" } })).status()).toBe(401);
});
