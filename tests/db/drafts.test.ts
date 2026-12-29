import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { api, createActive, createDraft, createUsers, db, inDays, rpc, storage, type User } from "./helpers";

const settings = {
  title: "新名稱", description: "說明", draws_per_person: 3, allow_owner_draw: true,
  qr_ttl_minutes: null, starts_at: null, ends_at: inDays(2),
};
const prize = (name: string, quantity: number, image_path: string | null = null) => ({
  name, quantity, image_path, is_consolation: false,
});
const save = (user: User, id: string, prizes: unknown, changes: object = {}) =>
  rpc<string[]>(user, "save_draft", {
    p_machine_id: id, p_settings: { ...settings, ...changes }, p_prizes: prizes,
  });
const names = async (id: string) =>
  (await db.query("select name from public.prizes where machine_id = $1 order by sort_order", [id]))
    .rows.map((row) => row.name);

describe("save_draft", () => {
  test("一次儲存設定與獎項順序，發布後籤數一致", async () => {
    const [owner] = await createUsers(1);
    const id = await createDraft(owner, [{ name: "舊", quantity: 1 }]);
    await save(owner, id, [prize("乙", 4), prize("甲", 2)]);
    expect(await names(id)).toEqual(["乙", "甲"]);
    const { data } = await api(owner, "GET", `machines?id=eq.${id}&select=title,draws_per_person,qr_ttl_minutes`);
    expect(data).toEqual([{ title: "新名稱", draws_per_person: 3, qr_ttl_minutes: null }]);

    await rpc(owner, "publish_machine", { p_machine_id: id });
    const { rows } = await db.query(
      `select p.name, p.quantity, count(t.id)::int as tickets from public.prizes p
       join public.tickets t on t.prize_id = p.id where p.machine_id = $1 group by p.id order by p.name`, [id]);
    expect(rows).toEqual([
      { name: "乙", quantity: 4, tickets: 4 }, { name: "甲", quantity: 2, tickets: 2 },
    ]);
  });

  test("任何一項不合格時整份都不儲存", async () => {
    const [owner] = await createUsers(1);
    const id = await createDraft(owner, [{ name: "原本", quantity: 1 }]);
    await expect(save(owner, id, [prize("好", 1), prize("壞", 501)])).rejects.toThrow();
    await expect(save(owner, id, [prize("好", 1)], { title: "" })).rejects.toThrow();
    await expect(save(owner, id, "x")).rejects.toThrow("INVALID_REQUEST");
    await expect(save(owner, id, Array.from({ length: 31 }, () => prize("多", 1)))).rejects.toThrow("PRIZE_LIMIT_REACHED");
    expect(await names(id)).toEqual(["原本"]);
  });

  test("不能儲存已發布或他人的機台，訪客不能呼叫", async () => {
    const [owner, stranger] = await createUsers(2);
    const active = await createActive(owner, [{ name: "原本", quantity: 1 }]);
    const draft = await createDraft(owner, [{ name: "原本", quantity: 1 }]);
    await expect(save(owner, active, [])).rejects.toThrow("MACHINE_LOCKED");
    await expect(save(stranger, draft, [])).rejects.toThrow("MACHINE_LOCKED");
    await expect(rpc(null, "save_draft", { p_machine_id: draft, p_settings: {}, p_prizes: [] }))
      .rejects.toThrow(/permission denied/);
    expect([await names(active), await names(draft)]).toEqual([["原本"], ["原本"]]);
  });

  test("回傳不再使用的圖片，仍被其他機台引用的不回傳", async () => {
    const [owner, stranger] = await createUsers(2);
    const image = (user: User) => `${user.id}/${randomUUID()}.webp`;
    const [a, b] = [image(owner), image(owner)];
    const id = await createDraft(owner, []);
    await save(owner, id, [prize("A", 1, a), prize("B", 1, b)]);
    await rpc(owner, "copy_machine", { p_machine_id: id });
    await db.query("update public.prizes set image_path = null where image_path = $1 and machine_id <> $2", [b, id]);
    expect(await save(owner, id, [prize("A", 1)])).toEqual([b]);
    await expect(save(owner, id, [prize("A", 1, image(stranger))])).rejects.toThrow(/row-level security/);
  });
});

describe("圖片儲存空間", () => {
  const path = (user: User, name = `${randomUUID()}.webp`) => `prize-images/${user.id}/${name}`;
  const file = () => Buffer.from("RIFF0000WEBP");

  test("只能上傳到自己的資料夾，並限制類型、檔名與大小", async () => {
    const [owner, stranger] = await createUsers(2);
    expect(await storage(owner, "POST", path(owner), file())).toBe(true);
    expect(await storage(owner, "POST", path(stranger), file())).toBe(false);
    expect(await storage(null, "POST", path(owner), file())).toBe(false);
    expect(await storage(owner, "POST", path(owner), file(), "image/svg+xml")).toBe(false);
    expect(await storage(owner, "POST", path(owner, "x.html"), file())).toBe(false);
    expect(await storage(owner, "POST", path(owner), Buffer.alloc(2 * 1024 * 1024 + 1))).toBe(false);
  });

  test("不能覆寫，也不能刪除他人或使用中的圖片", async () => {
    const [owner, stranger] = await createUsers(2);
    const name = `${randomUUID()}.webp`;
    const target = path(owner, name);
    await storage(owner, "POST", target, file());
    expect(await storage(owner, "PUT", target, file())).toBe(false);
    const id = await createDraft(owner, []);
    await save(owner, id, [prize("A", 1, `${owner.id}/${name}`)]);
    expect(await storage(owner, "DELETE", target)).toBe(false);
    expect(await storage(stranger, "DELETE", target)).toBe(false);
    await save(owner, id, []);
    expect(await storage(owner, "DELETE", target)).toBe(true);
  });
});
