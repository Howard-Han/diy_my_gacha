import { describe, expect, test, vi } from "vitest";
import { fitWithin } from "@/lib/machines/shrink-image";
import { type DrawResponse, requestDraw } from "@/lib/play/draw";
import { detectInAppBrowser } from "@/lib/play/in-app-browser";
import { chance } from "@/lib/play/state";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko)";

test.each([
  [`${IOS} Version/18.5 Mobile/15E148 Safari/604.1`, null],
  [`${IOS} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, null],
  [`${ANDROID} Chrome/140.0.0.0 Mobile Safari/537.36`, null],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", null],
  [`${IOS} Mobile/15E148 Safari Line/15.8.0`, "line"],
  [`${ANDROID} Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 Line/15.8.0/IAB`, "line"],
  [`${IOS} Mobile/22F76 Instagram 380.0.0`, "other"],
  [`${IOS} Mobile/22F76 [FBAN/FBIOS;FBAV/500.0]`, "other"],
  [`${ANDROID.replace("Pixel 9", "Pixel 9; wv")} Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36`, "other"],
  [`${IOS} Mobile/15E148`, "other"],
])("內建瀏覽器：%s", (userAgent, expected) => {
  expect(detectInAppBrowser(userAgent)).toBe(expected);
});

test("機率 = 剩餘 ÷ 總剩餘", () => {
  expect(chance(1, 3)).toBe("33.3%");
  expect(chance(1, 1000)).toBe("0.1%");
  expect(chance(5, 5)).toBe("100%");
  expect(chance(0, 0)).toBe("0%");
});

test("縮圖保持比例，不放大", () => {
  expect(fitWithin(4000, 3000, 800)).toEqual({ width: 800, height: 600 });
  expect(fitWithin(300, 200, 800)).toEqual({ width: 300, height: 200 });
  expect(fitWithin(10000, 1, 800)).toEqual({ width: 800, height: 1 });
});

describe("抽獎請求", () => {
  const row = { draw_id: "d", prize_id: "p", redeem_code: "ABC123", error_code: null };
  const drawn: DrawResponse = { data: [row], error: null, status: 200 };
  const offline: DrawResponse = { data: null, error: { message: "Failed to fetch" }, status: 0 };

  test("斷線或例外時以同一個 requestId 重試", async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(offline)
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(drawn);
    expect(await requestDraw(send, "r1", 0)).toEqual({ kind: "drawn", drawId: "d", prizeId: "p", redeemCode: "ABC123" });
    expect(send.mock.calls.map(([id]) => id)).toEqual(["r1", "r1", "r1"]);
  });

  test("一直沒有回應時回報未知，不當成失敗", async () => {
    const send = vi.fn().mockResolvedValue(offline);
    expect(await requestDraw(send, "r1", 0)).toEqual({ kind: "unknown" });
    expect(send).toHaveBeenCalledTimes(3);
  });

  test("明確拒絕或登入過期時不重試", async () => {
    const refused = vi.fn().mockResolvedValue({ ...drawn, data: [{ ...row, draw_id: null, error_code: "SOLD_OUT" }] });
    expect(await requestDraw(refused, "r1", 0)).toEqual({ kind: "refused", code: "SOLD_OUT" });
    const expired = vi.fn().mockResolvedValue({ ...offline, status: 401 });
    expect(await requestDraw(expired, "r1", 0)).toEqual({ kind: "signed-out" });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });
});
