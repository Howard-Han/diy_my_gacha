import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  addParticipants, api, createActive, createDraft, createUser, createUsers, db, draw, getToken,
  inDays, join, rpc, scan,
} from "./helpers";

type PlayState = {
  availability: string;
  draws_left: number;
  total_remaining: number;
  stock_added_at: string[];
  prizes: { name: string; total: number; remaining: number }[];
  draws: { redeem_code: string | null; voided_at: string | null }[];
};
const play = (user: Parameters<typeof rpc>[0], id: string) =>
  rpc<PlayState>(user, "get_play_state", { p_machine_id: id });

/** 模擬時間經過：把活動整體往前移。 */
const shift = (id: string, interval: string) =>
  db.query(
    `update public.machines set starts_at = starts_at - $2::interval, ends_at = ends_at - $2::interval,
       ended_at = ended_at - $2::interval where id = $1`, [id, interval]);

describe("發布", () => {
  test("籤數與各獎項設定一致，不能重複發布", async () => {
    const owner = await createUser();
    const id = await createActive(owner, [
      { name: "A", quantity: 1 }, { name: "B", quantity: 20 }, { name: "銘謝惠顧", quantity: 79, is_consolation: true },
    ]);
    const { rows } = await db.query(
      `select p.name, count(*)::int as n from public.tickets t join public.prizes p on p.id = t.prize_id
       where t.machine_id = $1 group by p.name order by n`, [id]);
    expect(rows).toEqual([{ name: "A", n: 1 }, { name: "B", n: 20 }, { name: "銘謝惠顧", n: 79 }]);
    await expect(rpc(owner, "publish_machine", { p_machine_id: id })).rejects.toThrow("ALREADY_PUBLISHED");
  });

  test("擋下不完整或超過限制的設定", async () => {
    const owner = await createUser();
    const cases: [string, Parameters<typeof createDraft>[1], object][] = [
      ["INVALID_PRIZE_COUNT", [], {}],
      ["TOO_MANY_TICKETS", [{ name: "A", quantity: 500 }, { name: "B", quantity: 500 }, { name: "C", quantity: 1 }], {}],
      ["INVALID_SCHEDULE", [{ name: "A", quantity: 1 }], { ends_at: null }],
      ["INVALID_SCHEDULE", [{ name: "A", quantity: 1 }], { ends_at: inDays(-1) }],
      ["INVALID_SCHEDULE", [{ name: "A", quantity: 1 }], { ends_at: inDays(31) }],
    ];
    for (const [error, prizes, settings] of cases) {
      const id = await createDraft(owner, prizes, settings);
      await expect(rpc(owner, "publish_machine", { p_machine_id: id })).rejects.toThrow(error);
      const { rows } = await db.query(
        "select status, (select count(*)::int from public.tickets where machine_id = m.id) as n from public.machines m where id = $1", [id]);
      expect(rows[0]).toEqual({ status: "draft", n: 0 });
    }
  });

  test("4.1 節的欄位限制", async () => {
    const owner = await createUser();
    const id = await createDraft(owner, []);
    const badMachines = [
      { title: "" }, { title: "   " }, { title: "字".repeat(51) }, { description: "字".repeat(501) },
      { draws_per_person: 0 }, { draws_per_person: 21 }, { qr_ttl_minutes: 7 },
      { starts_at: inDays(2), ends_at: inDays(1) }, { starts_at: inDays(0), ends_at: inDays(31) },
    ];
    for (const body of badMachines) {
      expect((await api(owner, "PATCH", `machines?id=eq.${id}`, body)).status, JSON.stringify(body)).toBe(400);
    }
    const badPrizes = [
      { name: "" }, { name: "字".repeat(51) }, { quantity: 0 }, { quantity: 501 },
      { image_path: "../secret.png" }, { image_path: `${owner.id}/${randomUUID()}.svg` },
    ];
    for (const body of badPrizes) {
      const result = await api(owner, "POST", "prizes", { machine_id: id, name: "獎", quantity: 1, ...body });
      expect(result.status, JSON.stringify(body)).toBeGreaterThanOrEqual(400);
    }
    for (let i = 0; i < 30; i++) {
      await api(owner, "POST", "prizes", { machine_id: id, name: `獎${i}`, quantity: 1 });
    }
    const extra = await api(owner, "POST", "prizes", { machine_id: id, name: "第31種", quantity: 1 });
    expect(extra.data.message).toBe("PRIZE_LIMIT_REACHED");
  });
});

describe("QR 與加入", () => {
  test("換 QR 後舊的失效，但已取得的憑證仍可加入", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    const first = await getToken(owner, id);
    expect(await getToken(owner, id)).toEqual({ ...first, server_time: expect.any(String) });
    expect(first.token).toMatch(/^[\w-]{32}$/);
    const pass = await scan(first.token);

    const second = await getToken(owner, id, true);
    expect(second.token).not.toBe(first.token);
    expect((await scan(first.token)).error_code).toBe("QR_INVALID");
    expect((await scan("不存在")).error_code).toBe("QR_INVALID");

    const joined = await join(person, pass.pass_id, "  小華  ");
    expect(joined.machine_id).toBe(id);
    const { rows } = await db.query(
      "select display_name, email from public.participants where id = $1", [joined.participant_id]);
    expect(rows[0]).toEqual({ display_name: "小華", email: person.email });
    // 重複加入回傳原資格，不產生第二筆
    expect((await join(person, pass.pass_id, "別名")).participant_id).toBe(joined.participant_id);
  });

  test("到期的 QR 自動換新，到期的憑證不能用", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    const first = await getToken(owner, id);
    const pass = await scan(first.token);
    await db.query("update public.entry_tokens set expires_at = now() - interval '1 second' where machine_id = $1", [id]);
    await db.query("update public.entry_passes set expires_at = now() - interval '1 second' where id = $1", [pass.pass_id]);
    expect((await scan(first.token)).error_code).toBe("QR_INVALID");
    expect((await getToken(owner, id)).token).not.toBe(first.token);
    expect((await join(person, pass.pass_id)).error_code).toBe("PASS_EXPIRED");
    expect((await join(person, randomUUID())).error_code).toBe("PASS_INVALID");
  });

  test("整場有效的 QR 隨活動延長，結束後說明已結束", async () => {
    const owner = await createUser();
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }], { qr_ttl_minutes: null });
    const token = await getToken(owner, id);
    expect(token.whole_event).toBe(true);
    const endsAt = inDays(3);
    await rpc(owner, "update_live_settings", {
      p_machine_id: id, p_description: "延長", p_qr_ttl_minutes: null, p_ends_at: endsAt,
    });
    const extended = await getToken(owner, id);
    expect(extended.token).toBe(token.token);
    expect(new Date(extended.expires_at).toISOString()).toBe(endsAt);

    await shift(id, "4 days");
    await db.query("update public.entry_tokens set expires_at = now() - interval '1 day' where machine_id = $1", [id]);
    expect((await scan(token.token)).error_code).toBe("ENDED");
  });

  test("加入頁只對持有憑證的登入者顯示活動，並說明不能加入的原因", async () => {
    const [owner, member, other] = await createUsers(3);
    const id = await createActive(owner, [{ name: "獎", quantity: 1 }], { title: "春酒" });
    const { token, status, server_time } = await getToken(owner, id);
    expect(status).toBe("active");
    expect(Math.abs(Date.parse(server_time) - Date.now())).toBeLessThan(60_000);
    const { pass_id } = await scan(token);
    const view = (user: Parameters<typeof rpc>[0], pass = pass_id) => rpc(user, "get_entry_pass", { p_pass_id: pass });

    await expect(view(null)).rejects.toThrow();
    expect(await view(member)).toEqual({ title: "春酒", description: "" });
    expect(await view(member, randomUUID())).toEqual({ error_code: "PASS_INVALID" });
    expect(await view(owner)).toEqual({ error_code: "OWNER_CANNOT_DRAW" });

    await join(member, pass_id);
    expect(await view(member)).toEqual({ joined_machine_id: id });
    expect(await view(other)).toEqual({ error_code: "PASS_USED" });

    const fresh = await scan(token);
    await rpc(owner, "set_machine_status", { p_machine_id: id, p_status: "paused" });
    expect(await view(other, fresh.pass_id)).toEqual({ error_code: "PAUSED" });
    await rpc(owner, "set_machine_status", { p_machine_id: id, p_status: "ended" });
    expect(await view(other, fresh.pass_id)).toEqual({ error_code: "ENDED" });
  });

  test("大量無效 QR 不會擋住有效的 QR", async () => {
    const owner = await createUser();
    const id = await createActive(owner, [{ name: "獎", quantity: 1 }]);
    const { token } = await getToken(owner, id);
    expect((await scan("x".repeat(32))).error_code).toBe("QR_INVALID");
    // 把所有 IP 計數推到上限
    await db.query("update private.rate_limits set hits = 3000, window_start = clock_timestamp() where key like 'pass-ip:%'");
    try {
      expect((await scan("x".repeat(32))).error_code).toBe("RATE_LIMITED");
      expect((await scan(token)).error_code).toBeNull();
    } finally {
      await db.query("delete from private.rate_limits where key like 'pass-ip:%'");
    }
  });

  test("暫停時不能加入；開始前可以先加入但不能抽", async () => {
    const [owner, person, late] = await createUsers(3);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }], { starts_at: inDays(1), ends_at: inDays(2) });
    const { token } = await getToken(owner, id);
    const [pass, latePass] = [await scan(token), await scan(token)];
    expect((await join(person, pass.pass_id)).error_code).toBeNull();
    expect((await draw(person, id)).error_code).toBe("NOT_STARTED");
    expect((await play(person, id)).availability).toBe("NOT_STARTED");

    await rpc(owner, "set_machine_status", { p_machine_id: id, p_status: "paused" });
    expect((await scan(token)).error_code).toBe("PAUSED");
    expect((await join(late, latePass.pass_id)).error_code).toBe("PAUSED");
    expect((await draw(person, id)).error_code).toBe("PAUSED");
  });

  test("建立者預設不能加入自己的機台，開啟後可以", async () => {
    const owner = await createUser();
    for (const allowed of [false, true]) {
      const id = await createActive(owner, [{ name: "獎", quantity: 1 }], { allow_owner_draw: allowed });
      const pass = await scan((await getToken(owner, id)).token);
      expect((await join(owner, pass.pass_id)).error_code).toBe(allowed ? null : "OWNER_CANNOT_DRAW");
      if (allowed) expect((await draw(owner, id)).error_code).toBeNull();
    }
  });

  test("顯示名稱不合格時不消耗憑證", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 1 }]);
    const pass = await scan((await getToken(owner, id)).token);
    for (const name of ["", "   ", "字".repeat(31), "a\nb"]) {
      expect((await join(person, pass.pass_id, name)).error_code).toBe("INVALID_NAME");
    }
    expect((await join(person, pass.pass_id, "可以")).error_code).toBeNull();
  });
});

describe("抽獎後的管理", () => {
  test("作廢後籤可再次抽出、次數恢復；抽獎者看不到原因", async () => {
    const [owner, alice, bob] = await createUsers(3);
    const id = await createActive(owner, [{ name: "唯一", quantity: 1 }]);
    await addParticipants(id, [alice, bob]);
    const requestId = randomUUID();
    const first = await draw(alice, id, requestId);
    expect((await play(alice, id)).availability).toBe("LIMIT_REACHED");
    expect((await play(bob, id)).availability).toBe("SOLD_OUT");
    expect((await draw(bob, id)).error_code).toBe("SOLD_OUT");

    await expect(rpc(owner, "void_draw", { p_draw_id: first.draw_id, p_reason: "  " })).rejects.toThrow("INVALID_REASON");
    await rpc(owner, "void_draw", { p_draw_id: first.draw_id, p_reason: "秘密原因" });
    const state = await play(alice, id);
    expect(state).toMatchObject({ availability: "OPEN", draws_left: 1, total_remaining: 1 });
    expect(state.draws[0].voided_at).toBeTruthy();
    expect(JSON.stringify(state)).not.toContain("秘密原因");

    // 舊請求重送仍回傳原紀錄，不會多抽一次
    expect((await draw(alice, id, requestId)).draw_id).toBe(first.draw_id);
    const second = await draw(alice, id);
    expect(second.draw_id).not.toBe(first.draw_id);
    const { rows } = await db.query("select distinct ticket_id from public.draws where machine_id = $1", [id]);
    expect(rows).toHaveLength(1);
  });

  test("兌獎、取消兌獎與作廢的先後限制", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    await addParticipants(id, [person]);
    const { draw_id: drawId, redeem_code: code } = await draw(person, id);
    expect(code).toMatch(/^[0-9A-F]{6}$/);
    const redeem = (value: boolean) => rpc(owner, "set_redeemed", { p_draw_id: drawId, p_redeemed: value });
    const voidIt = () => rpc(owner, "void_draw", { p_draw_id: drawId, p_reason: "誤抽" });

    // 活動結束後仍可兌獎和作廢
    await rpc(owner, "set_machine_status", { p_machine_id: id, p_status: "ended" });
    await redeem(true);
    await redeem(true);
    await expect(voidIt()).rejects.toThrow("ALREADY_REDEEMED");
    await redeem(false);
    await voidIt();
    await expect(redeem(true)).rejects.toThrow("VOIDED");
    expect((await play(person, id)).draws).toHaveLength(1);
    const { rows } = await db.query(
      "select action from public.audit_logs where machine_id = $1 order by id", [id]);
    expect(rows.map((row) => row.action)).toEqual([
      "published", "status_changed", "redeemed", "redeem_cancelled", "draw_voided",
    ]);
  });

  test("銘謝惠顧不顯示兌獎碼，也不能兌獎", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "銘謝惠顧", quantity: 5, is_consolation: true }]);
    await addParticipants(id, [person]);
    const { draw_id: drawId } = await draw(person, id);
    expect((await play(person, id)).draws[0].redeem_code).toBeNull();
    await expect(rpc(owner, "set_redeemed", { p_draw_id: drawId, p_redeemed: true })).rejects.toThrow("NOT_REDEEMABLE");
  });

  test("封鎖後不能抽，解除後恢復", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    await addParticipants(id, [person]);
    const { rows: [participant] } = await db.query("select id from public.participants where machine_id = $1", [id]);
    const block = (value: boolean) =>
      rpc(owner, "set_participant_blocked", { p_participant_id: participant.id, p_blocked: value });
    await block(true);
    expect((await draw(person, id)).error_code).toBe("BLOCKED");
    await block(false);
    expect((await draw(person, id)).error_code).toBeNull();
  });

  test("追加獎項：籤數、限制與紀錄", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "A", quantity: 499 }, { name: "B", quantity: 499 }]);
    await addParticipants(id, [person]);
    const { rows: prizes } = await db.query("select id, name from public.prizes where machine_id = $1 order by name", [id]);
    const add = (args: object) => rpc(owner, "add_prize_stock", { p_machine_id: id, ...args });

    await add({ p_quantity: 1, p_prize_id: prizes[0].id });
    await expect(add({ p_quantity: 1, p_prize_id: prizes[0].id })).rejects.toThrow("INVALID_QUANTITY");
    await expect(add({ p_quantity: -1, p_prize_id: prizes[1].id })).rejects.toThrow("INVALID_QUANTITY");
    await expect(add({ p_quantity: 1, p_prize_id: prizes[1].id, p_name: "改名" })).rejects.toThrow("PRIZE_LOCKED");
    await expect(add({ p_quantity: 1, p_prize_id: randomUUID() })).rejects.toThrow("NOT_FOUND");
    await add({ p_quantity: 1, p_name: "C" });
    await expect(add({ p_quantity: 1, p_name: "D" })).rejects.toThrow("TOO_MANY_TICKETS");

    const state = await play(person, id);
    expect(state.prizes.map(({ name, total, remaining }) => [name, total, remaining])).toEqual([
      ["A", 500, 500], ["B", 499, 499], ["C", 1, 1],
    ]);
    expect(state.stock_added_at).toHaveLength(2);
  });
});

describe("狀態與時間", () => {
  test("只允許 4.2 節的狀態轉換", async () => {
    const owner = await createUser();
    const id = await createDraft(owner, [{ name: "獎", quantity: 1 }]);
    const set = (status: string | null) => rpc(owner, "set_machine_status", { p_machine_id: id, p_status: status });
    for (const status of ["active", "paused", "ended"]) await expect(set(status)).rejects.toThrow("INVALID_TRANSITION");
    await rpc(owner, "publish_machine", { p_machine_id: id });
    for (const status of ["draft", "active", "x", null]) await expect(set(status)).rejects.toThrow("INVALID_TRANSITION");
    await set("paused");
    await set("active");
    await set("ended");
    for (const status of ["draft", "active", "paused", "ended"]) await expect(set(status)).rejects.toThrow("INVALID_TRANSITION");
  });

  test("自然截止後不能抽，延長後恢復；不能提前或超過 30 天", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    await addParticipants(id, [person]);
    await shift(id, "2 days");
    expect((await draw(person, id)).error_code).toBe("ENDED");
    expect((await play(person, id)).availability).toBe("ENDED");
    const extend = (endsAt: string) => rpc(owner, "update_live_settings", {
      p_machine_id: id, p_description: "", p_qr_ttl_minutes: 5, p_ends_at: endsAt,
    });
    for (const bad of [inDays(-3), inDays(-0.5), inDays(29)]) {
      await expect(extend(bad)).rejects.toThrow("INVALID_SCHEDULE");
    }
    await extend(inDays(1));
    expect((await draw(person, id)).error_code).toBeNull();
    await rpc(owner, "set_machine_status", { p_machine_id: id, p_status: "ended" });
    await expect(extend(inDays(2))).rejects.toThrow("NOT_ACTIVE");
  });

  test("抽獎頻率超過上限會被擋，且失敗的請求也計入", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    await addParticipants(id, [person]);
    const results = await Promise.all(Array.from({ length: 65 }, () => draw(person, id)));
    expect(results.filter((row) => row.error_code === "RATE_LIMITED")).toHaveLength(5);
    expect(results.filter((row) => row.error_code === "LIMIT_REACHED")).toHaveLength(59);
  });
});

describe("複製與刪除", () => {
  test("複製成新草稿；共用圖片在最後一台刪除時才回傳", async () => {
    const owner = await createUser();
    const id = await createDraft(owner, [{ name: "獎", quantity: 3 }]);
    const image = `${owner.id}/${randomUUID()}.webp`;
    await api(owner, "PATCH", `prizes?machine_id=eq.${id}`, { image_path: image });
    await rpc(owner, "publish_machine", { p_machine_id: id });
    const copyId = await rpc<string>(owner, "copy_machine", { p_machine_id: id });
    const { data } = await api(owner, "GET", `machines?id=eq.${copyId}&select=status,ends_at,prizes(name,quantity,image_path)`);
    expect(data).toEqual([{ status: "draft", ends_at: null, prizes: [{ name: "獎", quantity: 3, image_path: image }] }]);

    const remove = (machineId: string, title = "測試活動") =>
      rpc(owner, "delete_machine", { p_machine_id: machineId, p_confirm_title: title });
    await expect(remove(id, "錯的")).rejects.toThrow("TITLE_MISMATCH");
    expect(await remove(id)).toEqual([]);
    expect(await remove(copyId)).toEqual([image]);
  });

  test("刪除帳號：參加紀錄去識別化並保留，自己的機台一併刪除", async () => {
    const [owner, person] = await createUsers(2);
    const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
    const ownId = await createActive(person, [{ name: "獎", quantity: 5 }]);
    await addParticipants(id, [person]);
    await draw(person, id);
    await db.query("set role service_role; select public.anonymize_user('" + person.id + "'); reset role");
    await db.query("delete from auth.users where id = $1", [person.id]);
    const { data } = await api(owner, "GET", `participants?machine_id=eq.${id}&select=user_id,display_name,email,draws(id)`);
    expect(data).toEqual([{ user_id: null, display_name: "已刪除使用者", email: null, draws: [{ id: expect.any(String) }] }]);
    expect((await db.query("select 1 from public.machines where id = $1", [ownId])).rowCount).toBe(0);
  });

  test("每日清除只刪除超過 90 天的機台", async () => {
    const owner = await createUser();
    const prizes = [{ name: "獎", quantity: 1 }];
    const oldEnded = await createActive(owner, prizes);
    const recent = await createActive(owner, prizes);
    const oldDraft = await createDraft(owner, prizes);
    const newDraft = await createDraft(owner, prizes);
    await shift(oldEnded, "92 days");
    await shift(recent, "89 days");

    // 在交易中執行再復原，避免清除到開發用的本機資料
    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      await client.query("update public.machines set updated_at = now() - interval '91 days' where id = $1", [oldDraft]);
      await client.query("set local session_replication_role = origin");
      await client.query("set local role service_role");
      await client.query("select public.purge_expired()");
      const { rows } = await client.query("select id from public.machines where owner_id = $1", [owner.id]);
      expect(rows.map((row) => row.id).sort()).toEqual([recent, newDraft].sort());
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});
