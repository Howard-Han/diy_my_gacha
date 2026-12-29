import type { NextRequest } from "next/server";
import { redirectTo } from "@/lib/auth/redirect-to";
import { ENTRY_PASS_COOKIE } from "@/lib/play/entry-pass";
import { detectInAppBrowser } from "@/lib/play/in-app-browser";
import { createClient } from "@/lib/supabase/server";

/** 驗證 QR 並換取入場憑證。憑證存進 cookie 後，QR 更換也不影響後續加入。 */
export async function GET(request: NextRequest, { params }: RouteContext<"/j/[token]">) {
  const { token } = await params;
  if (!/^[\w-]{16,64}$/.test(token)) return redirectTo("/join?error=QR_INVALID");

  // cookie 不會帶到外部瀏覽器，所以要在換取憑證前先請使用者換瀏覽器
  const inApp = detectInAppBrowser(request.headers.get("user-agent") ?? "");
  if (inApp && !request.nextUrl.searchParams.has("stay")) {
    return redirectTo(`/open-in-browser?token=${token}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_entry_pass", { p_token: token });
  const row = data?.[0];
  if (error || !row) {
    console.error("換取入場憑證失敗", error?.message);
    return redirectTo("/join?error=NETWORK");
  }
  if (row.error_code) return redirectTo(`/join?error=${encodeURIComponent(row.error_code)}`);

  const response = redirectTo("/join");
  response.cookies.set({
    ...ENTRY_PASS_COOKIE,
    value: row.pass_id,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 15 * 60,
  });
  return response;
}
