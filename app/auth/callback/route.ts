import type { NextRequest } from "next/server";
import { redirectTo } from "@/lib/auth/redirect-to";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const code = params.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirectTo(next);
    console.error("登入交換失敗", error.code ?? error.name);
  }

  return redirectTo(`/auth/error?next=${encodeURIComponent(next)}`);
}
