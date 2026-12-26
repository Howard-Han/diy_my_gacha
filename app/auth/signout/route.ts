import { redirectTo } from "@/lib/auth/redirect-to";
import { createClient } from "@/lib/supabase/server";

// 只接受 POST，避免連結預先載入時誤登出
export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  return redirectTo("/");
}
