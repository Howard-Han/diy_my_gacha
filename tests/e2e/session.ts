import { randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

type Account = { email: string; password: string };

/** 在本機 Supabase 建立測試帳號（或重新登入既有帳號），並把真實 session 寫入瀏覽器 cookie。 */
export async function signInTestUser(context: BrowserContext, baseURL: string, existing?: Account) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error("E2E 測試只能使用本機 Supabase");
  }

  const jar = new Map<string, string>();
  const supabase = createServerClient(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (items) => items.forEach(({ name, value }) => jar.set(name, value)),
      },
    },
  );
  const account = existing ?? { email: `e2e-${randomUUID()}@example.com`, password: randomUUID() };
  const { data, error } = existing
    ? await supabase.auth.signInWithPassword(account)
    : await supabase.auth.signUp(account);
  if (error || !data.session) throw error ?? new Error("沒有取得 session");

  const cookies = [...jar]
    .filter(([, value]) => value)
    .map(([name, value]) => ({ name, value, url: baseURL }));
  if (!cookies.length) throw new Error("沒有取得 session cookie");
  await context.addCookies(cookies);

  // 排除 PKCE 的 code-verifier，只取 session cookie（過長時會分成 .0、.1）
  const cookieName = cookies
    .map(({ name }) => name.match(/^(sb-.+-auth-token)(?:\.\d+)?$/)?.[1])
    .find(Boolean);
  if (!cookieName) throw new Error("找不到 session cookie");
  return { ...account, session: data.session, cookieName };
}

/** 以該帳號的權限直接呼叫 Data API，用來快速準備測試情境。 */
export function dataApi(accessToken: string) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { global: { headers: { Authorization: `Bearer ${accessToken}` } }, auth: { persistSession: false } },
  );
}
