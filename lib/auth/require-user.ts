import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { loginPath } from "./safe-next-path";

export type CurrentUser = { id: string; email: string | null; name: string | null };

/** 以 getClaims() 驗證 JWT 簽章；不可改用 getSession()。 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims.sub) return null;

  const { sub, email, user_metadata: metadata } = data.claims;
  const name: unknown = metadata?.full_name ?? metadata?.name;
  return {
    id: sub,
    email: email ?? null,
    name: typeof name === "string" && name ? name : null,
  };
});

/** 每個受保護頁面都要呼叫，不可只依賴 proxy.ts。 */
export async function requireUser(currentPath: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(loginPath(currentPath));
  return user;
}
