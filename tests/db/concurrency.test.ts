import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import {
  addParticipants, api, createActive, createDraft, createUser, createUsers, db, draw, getToken,
  join, rpc, scan,
} from "./helpers";

const tally = (rows: { error_code: string | null }[]) => {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const key = row.error_code ?? "OK";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
};

test("100 人同時抽 50 張籤：50 人成功、50 人 SOLD_OUT，沒有重複籤", async () => {
  const [owner, ...people] = await createUsers(101);
  const id = await createActive(owner, [
    { name: "大獎", quantity: 5 },
    { name: "小獎", quantity: 45 },
  ]);
  await addParticipants(id, people);

  const results = await Promise.all(people.map((person) => draw(person, id)));

  expect(tally(results)).toEqual({ OK: 50, SOLD_OUT: 50 });
  const { rows } = await db.query(
    `select count(*)::int as draws, count(distinct ticket_id)::int as tickets,
            count(distinct participant_id)::int as people,
            count(*) filter (where p.name = '大獎')::int as grand
     from public.draws d join public.prizes p on p.id = d.prize_id where d.machine_id = $1`,
    [id],
  );
  expect(rows[0]).toEqual({ draws: 50, tickets: 50, people: 50, grand: 5 });
});

test("同一人同時送出 20 個請求、上限 3 次：剛好成功 3 次", async () => {
  const [owner, person] = await createUsers(2);
  const id = await createActive(owner, [{ name: "獎", quantity: 50 }], { draws_per_person: 3 });
  await addParticipants(id, [person]);

  const results = await Promise.all(Array.from({ length: 20 }, () => draw(person, id)));

  expect(tally(results)).toEqual({ OK: 3, LIMIT_REACHED: 17 });
});

test("同一 request_id 同時送出 10 次：只有一筆紀錄，回傳同一結果", async () => {
  const [owner, person] = await createUsers(2);
  const id = await createActive(owner, [{ name: "獎", quantity: 50 }], { draws_per_person: 5 });
  await addParticipants(id, [person]);
  const requestId = randomUUID();

  const results = await Promise.all(Array.from({ length: 10 }, () => draw(person, id, requestId)));

  expect(results[0].draw_id).toBeTruthy();
  for (const result of results) expect(result).toEqual(results[0]);
  const { rows } = await db.query("select count(*)::int as n from public.draws where machine_id = $1", [id]);
  expect(rows[0].n).toBe(1);
});

test("抽獎、作廢、追加同時執行，籤數仍一致", async () => {
  const [owner, ...people] = await createUsers(21);
  const id = await createActive(owner, [{ name: "獎", quantity: 15 }]);
  await addParticipants(id, people);
  const first = await Promise.all(people.slice(0, 10).map((person) => draw(person, id)));
  const { rows: [prize] } = await db.query("select id from public.prizes where machine_id = $1", [id]);

  await Promise.all([
    ...people.map((person) => draw(person, id)),
    ...first.map((row) => rpc(owner, "void_draw", { p_draw_id: row.draw_id, p_reason: "測試" })),
    ...Array.from({ length: 5 }, () =>
      rpc(owner, "add_prize_stock", { p_machine_id: id, p_quantity: 1, p_prize_id: prize.id })),
  ]);

  const { rows: [state] } = await db.query(
    `select (select quantity from public.prizes where id = $2) as quantity,
            (select count(*)::int from public.tickets where prize_id = $2) as tickets,
            (select count(*)::int from public.draws where machine_id = $1 and voided_at is null) as live,
            (select count(distinct ticket_id)::int from public.draws where machine_id = $1 and voided_at is null) as live_tickets,
            (select coalesce(max(n), 0)::int from (select count(*) as n from public.draws
              where machine_id = $1 and voided_at is null group by participant_id) x) as max_per_person`,
    [id, prize.id],
  );
  expect(state.quantity).toBe(20);
  expect(state.tickets).toBe(20);
  expect(state.live_tickets).toBe(state.live);
  expect(state.max_per_person).toBeLessThanOrEqual(1);
});

test("一張入場憑證同時給 5 人使用：只有一人加入", async () => {
  const [owner, ...people] = await createUsers(6);
  const id = await createActive(owner, [{ name: "獎", quantity: 5 }]);
  const pass = await scan((await getToken(owner, id)).token);

  const results = await Promise.all(people.map((person) => join(person, pass.pass_id)));

  expect(tally(results)).toEqual({ OK: 1, PASS_USED: 4 });
});

test("發布和編輯獎項同時執行，籤數與設定一致", async () => {
  const owner = await createUser();
  for (let round = 0; round < 5; round++) {
    const id = await createDraft(owner, [{ name: "獎", quantity: 3 }]);
    await Promise.all([
      ...Array.from({ length: 4 }, (_, i) =>
        api(owner, "POST", "prizes", { machine_id: id, name: `新增${i}`, quantity: 2 })),
      api(owner, "PATCH", `prizes?machine_id=eq.${id}&name=eq.獎`, { quantity: 7 }),
      rpc(owner, "publish_machine", { p_machine_id: id }),
    ]);
    const { rows } = await db.query(
      `select p.name, p.quantity, count(t.id)::int as tickets
       from public.prizes p left join public.tickets t on t.prize_id = p.id
       where p.machine_id = $1 group by p.id`,
      [id],
    );
    for (const row of rows) expect(row.tickets, row.name).toBe(row.quantity);
  }
});

test("同時建立機台也不會超過 20 台", async () => {
  const owner = await createUser();
  const results = await Promise.all(
    Array.from({ length: 25 }, () => api(owner, "POST", "machines", {})),
  );
  expect(results.filter((result) => result.status === 201)).toHaveLength(20);
});
