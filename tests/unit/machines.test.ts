import { describe, expect, it } from "vitest";
import { type DraftForm, fromRow, summarize, toPayload, validateDraft } from "@/lib/machines/draft";
import { statusLabel } from "@/lib/machines/status";
import { pickPrize } from "@/lib/machines/trial";
import { fromTaipeiInput, toTaipeiInput } from "@/lib/time";

const NOW = Date.parse("2027-01-10T04:00:00Z"); // 台北 12:00

const form = (changes: Partial<DraftForm> = {}): DraftForm => ({
  title: "尾牙", description: "", drawsPerPerson: "2", allowOwnerDraw: false, qrTtl: "10",
  startsAt: "", endsAt: "2027-01-11T12:00",
  prizes: [
    { key: "a", name: "大獎", quantity: "1", imagePath: null, isConsolation: false },
    { key: "b", name: "銘謝惠顧", quantity: "10", imagePath: null, isConsolation: true },
  ],
  ...changes,
});

describe("台北時間", () => {
  it("輸入值與 ISO 可互相轉換", () => {
    expect(fromTaipeiInput("2027-01-01T00:30")).toBe("2026-12-31T16:30:00.000Z");
    expect(toTaipeiInput("2026-12-31T16:30:00+00:00")).toBe("2027-01-01T00:30");
  });
  it("空白或格式錯誤回傳 null", () => {
    for (const value of ["", "abc", "2027-13-01T00:00"]) expect(fromTaipeiInput(value)).toBeNull();
    expect(toTaipeiInput(null)).toBe("");
  });
});

describe("草稿", () => {
  it("計算總數與可抽滿人數（無條件捨去）", () => {
    expect(summarize(form())).toEqual({ total: 11, perPerson: 2, people: 5 });
    expect(summarize(form({ drawsPerPerson: "" }))).toEqual({ total: 11, perPerson: null, people: 0 });
  });
  it("完整設定可以發布", () => expect(validateDraft(form(), true, NOW)).toEqual({}));
  it("儲存草稿時不要求時間和獎項", () =>
    expect(validateDraft(form({ endsAt: "", prizes: [] }), false, NOW)).toEqual({}));

  const prize = (quantity: string, name = "獎") => ({ key: "p", name, quantity, imagePath: null, isConsolation: false });
  it.each<[string, Partial<DraftForm>, string]>([
    ["空白名稱", { title: "  " }, "title"],
    ["名稱過長", { title: "字".repeat(51) }, "title"],
    ["次數為 0", { drawsPerPerson: "0" }, "drawsPerPerson"],
    ["次數有小數", { drawsPerPerson: "1.5" }, "drawsPerPerson"],
    ["次數過多", { drawsPerPerson: "21" }, "drawsPerPerson"],
    ["沒有結束時間", { endsAt: "" }, "endsAt"],
    ["結束時間已過", { endsAt: "2027-01-10T11:59" }, "endsAt"],
    ["超過 30 天", { endsAt: "2027-02-09T12:01" }, "endsAt"],
    ["早於開始時間", { startsAt: "2027-01-12T00:00" }, "endsAt"],
    ["沒有獎項", { prizes: [] }, "prizes"],
    ["總數過多", { prizes: [prize("500"), prize("500"), prize("1")] }, "prizes"],
    ["數量過多", { prizes: [prize("501")] }, "prize:p:quantity"],
    ["數量為負", { prizes: [prize("-1")] }, "prize:p:quantity"],
    ["獎項沒有名稱", { prizes: [prize("1", " ")] }, "prize:p:name"],
  ])("擋下：%s", (_, changes, field) => {
    expect(Object.keys(validateDraft(form(changes), true, NOW))).toEqual([field]);
  });

  it("存入與讀出後內容相同", () => {
    const original = form({ qrTtl: "whole", startsAt: "2027-01-10T18:00" });
    const { settings, prizes } = toPayload(original);
    expect(settings.qr_ttl_minutes).toBeNull();
    const row = { ...settings, prizes: prizes.map((item, index) => ({ ...item, id: "ab"[index] })) };
    expect(fromRow(row)).toEqual(original);
  });
});

describe("狀態標籤", () => {
  const live = { status: "active", starts_at: "2027-01-10T03:00:00Z", ends_at: "2027-01-10T05:00:00Z" };
  it.each([
    [{ ...live, status: "draft" }, 5, "草稿"],
    [live, 5, "進行中"],
    [live, 0, "已抽完"],
    [{ ...live, starts_at: "2027-01-10T04:30:00Z" }, 5, "尚未開始"],
    [{ ...live, ends_at: "2027-01-10T04:00:00Z" }, 5, "已截止"],
    [{ ...live, status: "paused" }, 5, "暫停中"],
    [{ ...live, status: "ended" }, 5, "已結束"],
  ])("%o → %s", (machine, remaining, text) => {
    expect(statusLabel(machine, remaining, NOW).text).toBe(text);
  });
});

describe("試抽", () => {
  it("依剩餘數量加權，不會選到數量為 0 的獎項", () => {
    const picks = Array.from({ length: 10 }, (_, i) => pickPrize([1, 0, 9], i / 10));
    expect(picks).toEqual([0, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  });
  it("抽完時回傳 null", () => expect(pickPrize([0, 0], 0.5)).toBeNull());
});
