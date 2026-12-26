import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import {
  addParticipants, api, createActive, createDraft, createUsers, db, draw, getToken, inDays, rpc,
  scan, type User,
} from "./helpers";

let owner: User, stranger: User, alice: User, bob: User;
let machineId: string, draftId: string, aliceDraw: string, bobDraw: string;

beforeAll(async () => {
  [owner, stranger, alice, bob] = await createUsers(4);
  machineId = await createActive(owner, [{ name: "獎", quantity: 10 }], { draws_per_person: 2 });
  draftId = await createDraft(owner, [{ name: "獎", quantity: 1 }]);
  await addParticipants(machineId, [alice, bob]);
  aliceDraw = (await draw(alice, machineId)).draw_id!;
  bobDraw = (await draw(bob, machineId)).draw_id!;
  await scan((await getToken(owner, machineId)).token);
});

const TABLES = [
  "machines", "prizes", "tickets", "entry_tokens", "entry_passes", "participants", "draws", "audit_logs",
];

describe("讀取", () => {
  test.each(["tickets", "entry_tokens", "entry_passes"])("沒有人能讀取 %s", async (table) => {
    for (const user of [owner, alice, null]) {
      const { status } = await api(user, "GET", `${table}?select=*`);
      expect([401, 403]).toContain(status);
    }
  });

  test.each(["machines", "prizes", "participants", "draws", "audit_logs"])(
    "%s 只有建立者看得到",
    async (table) => {
      expect((await api(owner, "GET", table)).data.length).toBeGreaterThan(0);
      for (const user of [stranger, alice]) {
        expect(await api(user, "GET", table)).toEqual({ status: 200, data: [] });
      }
      expect([401, 403]).toContain((await api(null, "GET", table)).status);
    },
  );

  test("抽獎者只看得到自己的結果", async () => {
    const state = await rpc<{ draws: { id: string }[] }>(alice, "get_play_state", {
      p_machine_id: machineId,
    });
    expect(state.draws.map((row) => row.id)).toEqual([aliceDraw]);
    const text = JSON.stringify(state) + JSON.stringify(await rpc(alice, "get_my_draws"));
    for (const secret of [bobDraw, bob.id, bob.email, owner.id]) expect(text).not.toContain(secret);
  });

  test("未加入者不能讀取抽獎頁資料，建立者也不例外", async () => {
    for (const user of [stranger, owner]) {
      await expect(rpc(user, "get_play_state", { p_machine_id: machineId })).rejects.toThrow("NOT_JOINED");
    }
    expect((await draw(stranger, machineId)).error_code).toBe("NOT_JOINED");
  });
});

describe("寫入", () => {
  test.each(["tickets", "entry_tokens", "entry_passes", "participants", "draws", "audit_logs"])(
    "前端不能新增、修改、刪除 %s",
    async (table) => {
      for (const user of [owner, alice, null]) {
        const filter = `${table}?machine_id=eq.${machineId}`;
        for (const [method, path, body] of [
          ["POST", table, { machine_id: machineId }],
          ["PATCH", filter, { machine_id: machineId }],
          ["DELETE", filter, undefined],
        ] as const) {
          expect([401, 403], `${method} ${table}`).toContain((await api(user, method, path, body)).status);
        }
      }
    },
  );

  test("不能直接修改狀態、發布時間或擁有者", async () => {
    for (const body of [
      { status: "active" }, { published_at: inDays(0) }, { owner_id: stranger.id }, { ended_at: null },
    ]) {
      expect((await api(owner, "PATCH", `machines?id=eq.${draftId}`, body)).status).toBe(403);
    }
    expect((await api(owner, "POST", "machines", { owner_id: stranger.id })).status).toBe(403);
    expect((await api(owner, "DELETE", `machines?id=eq.${draftId}`)).status).toBe(403);
  });

  test("發布後不能直接修改機台或獎項", async () => {
    const machine = await api(owner, "PATCH", `machines?id=eq.${machineId}`, { title: "改名" });
    expect(machine.data).toEqual([]);
    const update = await api(owner, "PATCH", `prizes?machine_id=eq.${machineId}`, { quantity: 1 });
    expect(update.data).toEqual([]);
    const remove = await api(owner, "DELETE", `prizes?machine_id=eq.${machineId}`);
    expect(remove.data).toEqual([]);
    const insert = await api(owner, "POST", "prizes", { machine_id: machineId, name: "x", quantity: 1 });
    expect(insert.status).toBeGreaterThanOrEqual(400);

    const { rows } = await db.query(
      `select m.title, p.quantity from public.machines m join public.prizes p on p.machine_id = m.id
       where m.id = $1`, [machineId]);
    expect(rows).toEqual([{ title: "測試活動", quantity: 10 }]);
  });

  test("不能修改他人的草稿", async () => {
    const path = `machines?id=eq.${draftId}`;
    expect((await api(stranger, "PATCH", path, { title: "入侵" })).data).toEqual([]);
    const insert = await api(stranger, "POST", "prizes", { machine_id: draftId, name: "x", quantity: 1 });
    expect(insert.status).toBeGreaterThanOrEqual(400);
    expect((await api(stranger, "PATCH", `prizes?machine_id=eq.${draftId}`, { name: "x" })).data).toEqual([]);
    expect((await api(stranger, "DELETE", `prizes?machine_id=eq.${draftId}`)).data).toEqual([]);
  });

  test("不能引用他人資料夾的圖片", async () => {
    const image = (userId: string) => `${userId}/${randomUUID()}.png`;
    const path = `prizes?machine_id=eq.${draftId}`;
    expect((await api(owner, "PATCH", path, { image_path: image(stranger.id) })).status).toBe(403);
    expect((await api(owner, "PATCH", path, { image_path: image(owner.id) })).data).toHaveLength(1);
    await expect(rpc(owner, "add_prize_stock", {
      p_machine_id: machineId, p_quantity: 1, p_name: "新", p_image_path: image(stranger.id),
    })).rejects.toThrow("INVALID_IMAGE");
  });

  test("他人不能呼叫建立者函式", async () => {
    const { rows: [participant] } = await db.query(
      "select id from public.participants where machine_id = $1 limit 1", [machineId]);
    const calls: [string, object][] = [
      ["publish_machine", { p_machine_id: draftId }],
      ["add_prize_stock", { p_machine_id: machineId, p_quantity: 1, p_name: "x" }],
      ["set_machine_status", { p_machine_id: machineId, p_status: "ended" }],
      ["get_or_rotate_token", { p_machine_id: machineId }],
      ["update_live_settings", {
        p_machine_id: machineId, p_description: "", p_qr_ttl_minutes: 10, p_ends_at: inDays(2),
      }],
      ["copy_machine", { p_machine_id: machineId }],
      ["delete_machine", { p_machine_id: machineId, p_confirm_title: "測試活動" }],
      ["set_redeemed", { p_draw_id: aliceDraw, p_redeemed: true }],
      ["void_draw", { p_draw_id: aliceDraw, p_reason: "x" }],
      ["set_participant_blocked", { p_participant_id: participant.id, p_blocked: true }],
    ];
    for (const [name, args] of calls) {
      for (const user of [stranger, alice]) {
        await expect(rpc(user, name, args), name).rejects.toThrow("NOT_FOUND");
      }
      await expect(rpc(null, name, args), name).rejects.toThrow(/permission denied/);
    }
  });

  test("伺服器專用函式不開放給使用者", async () => {
    await expect(rpc(owner, "anonymize_user", { p_user_id: alice.id })).rejects.toThrow(/permission denied/);
    await expect(rpc(owner, "purge_expired")).rejects.toThrow(/permission denied/);
  });
});

describe("權限總表：新增物件時若忘記設定，這裡會失敗", () => {
  test("所有資料表都啟用 RLS", async () => {
    const { rows } = await db.query(
      `select relname, relrowsecurity from pg_class
       where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r'`);
    expect(rows.filter((row) => !row.relrowsecurity)).toEqual([]);
    expect(rows.map((row) => row.relname)).toEqual(expect.arrayContaining(TABLES));
  });

  test("security definer 函式都固定 search_path", async () => {
    const { rows } = await db.query(
      `select proname from pg_proc
       where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef
         and not coalesce(proconfig, '{}') @> array['search_path=""']`);
    expect(rows).toEqual([]);
  });

  test("訪客只能執行 create_entry_pass", async () => {
    const { rows } = await db.query(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace
         and has_function_privilege('anon', oid, 'execute')`);
    expect(rows).toEqual([{ proname: "create_entry_pass" }]);
  });

  test("前端角色不能使用 private schema", async () => {
    const { rows } = await db.query(
      `select r, has_schema_privilege(r, 'private', 'usage') as allowed
       from unnest(array['anon', 'authenticated']) r`);
    expect(rows.filter((row) => row.allowed)).toEqual([]);
  });
});
