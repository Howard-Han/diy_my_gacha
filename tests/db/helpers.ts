import { createHmac, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, inject } from "vitest";

const config = inject("supabase");

/** 以 postgres 身分準備資料和核對結果；被測行為一律走 Data API。 */
export const db = new Pool({ connectionString: config.dbUrl, max: 4 });

export type User = { id: string; email: string; jwt: string };
export type DrawRow = {
  draw_id: string | null;
  prize_id: string | null;
  redeem_code: string | null;
  error_code: string | null;
};

const userIds: string[] = [];
afterAll(async () => {
  await db.query("delete from auth.users where id = any($1)", [userIds]);
  await db.end();
});

function signJwt(sub: string, email: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub,
    email,
    role: "authenticated",
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}`;
  return `${body}.${createHmac("sha256", config.jwtSecret).update(body).digest("base64url")}`;
}

export async function createUsers(count: number): Promise<User[]> {
  const users = Array.from({ length: count }, () => {
    const id = randomUUID();
    const email = `db-${id}@example.com`;
    return { id, email, jwt: signJwt(id, email) };
  });
  userIds.push(...users.map((user) => user.id));
  await db.query(
    `insert into auth.users (id, aud, role, email)
     select id, 'authenticated', 'authenticated', email
     from unnest($1::uuid[], $2::text[]) as u(id, email)`,
    [users.map((user) => user.id), users.map((user) => user.email)],
  );
  return users;
}

export async function createUser() {
  return (await createUsers(1))[0];
}

/** 以前端角色呼叫 Data API；user 為 null 時是未登入訪客。 */
export async function api(user: User | null, method: string, path: string, body?: unknown) {
  const response = await fetch(`${config.apiUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: config.publishableKey,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(user && { Authorization: `Bearer ${user.jwt}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

/** 以前端角色呼叫 Storage API。 */
export async function storage(
  user: User | null, method: string, path: string, body?: BodyInit, contentType = "image/webp",
) {
  const response = await fetch(`${config.apiUrl}/storage/v1/object/${path}`, {
    method,
    headers: {
      apikey: config.publishableKey,
      ...(body !== undefined && { "Content-Type": contentType }),
      ...(user && { Authorization: `Bearer ${user.jwt}` }),
    },
    body,
  });
  return response.ok;
}

/** 呼叫資料庫函式；資料庫拋出例外時，以其訊息作為 Error。 */
export async function rpc<T = unknown>(user: User | null, name: string, args: object = {}) {
  const { status, data } = await api(user, "POST", `rpc/${name}`, args);
  if (status >= 400) throw new Error(data.message);
  return data as T;
}

export async function draw(user: User, machineId: string, requestId: string = randomUUID()) {
  const rows = await rpc<DrawRow[]>(user, "draw_ticket", {
    p_machine_id: machineId,
    p_request_id: requestId,
  });
  return rows[0];
}

export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

type Prize = { name: string; quantity: number; is_consolation?: boolean };

export async function createDraft(owner: User, prizes: Prize[], settings: object = {}) {
  const machine = await api(owner, "POST", "machines", {
    title: "測試活動",
    ends_at: inDays(1),
    ...settings,
  });
  if (machine.status !== 201) throw new Error(JSON.stringify(machine.data));
  const id: string = machine.data[0].id;
  for (const [index, prize] of prizes.entries()) {
    const result = await api(owner, "POST", "prizes", {
      machine_id: id,
      sort_order: index,
      ...prize,
    });
    if (result.status !== 201) throw new Error(JSON.stringify(result.data));
  }
  return id;
}

export async function createActive(owner: User, prizes: Prize[], settings: object = {}) {
  const id = await createDraft(owner, prizes, settings);
  await rpc(owner, "publish_machine", { p_machine_id: id });
  return id;
}

/** 直接建立參加資格，略過 QR 流程。 */
export async function addParticipants(machineId: string, users: User[]) {
  await db.query(
    `insert into public.participants (machine_id, user_id, display_name, email)
     select $1, id, '測試者', email from unnest($2::uuid[], $3::text[]) as u(id, email)`,
    [machineId, users.map((user) => user.id), users.map((user) => user.email)],
  );
}

export async function scan(ownerToken: string) {
  const rows = await rpc<{ pass_id: string; error_code: string | null }[]>(
    null,
    "create_entry_pass",
    { p_token: ownerToken },
  );
  return rows[0];
}

export async function getToken(owner: User, machineId: string, force = false) {
  const rows = await rpc<{ token: string; expires_at: string; whole_event: boolean; status: string; server_time: string }[]>(
    owner,
    "get_or_rotate_token",
    { p_machine_id: machineId, p_force: force },
  );
  return rows[0];
}

export async function join(user: User, passId: string, name = "小明") {
  const rows = await rpc<
    { participant_id: string | null; machine_id: string | null; error_code: string | null }[]
  >(user, "join_machine", { p_pass_id: passId, p_name: name });
  return rows[0];
}
