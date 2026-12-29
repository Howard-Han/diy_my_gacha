"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { ENTRY_PASS_COOKIE, readEntryPass } from "@/lib/play/entry-pass";
import { createClient } from "@/lib/supabase/server";

export type JoinState = { name: string; error?: string };

export async function joinActivity(_previous: JoinState, formData: FormData): Promise<JoinState> {
  await requireUser("/join");
  const name = String(formData.get("name") ?? "").trim();
  const passId = await readEntryPass();
  if (!passId) redirect("/join?error=PASS_EXPIRED");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_machine", { p_pass_id: passId, p_name: name });
  const row = data?.[0];
  if (error || !row) {
    console.error("加入活動失敗", error?.message);
    return { name, error: "沒有成功，請確認網路後再按一次。" };
  }
  if (row.error_code === "INVALID_NAME") return { name, error: "請輸入 1 到 30 個字的名稱。" };
  if (row.error_code === "RATE_LIMITED") return { name, error: "嘗試太多次了，請等 1 分鐘再按一次。" };
  if (row.error_code) redirect(`/join?error=${encodeURIComponent(row.error_code)}`);

  (await cookies()).delete(ENTRY_PASS_COOKIE);
  redirect(`/play/${row.machine_id}`);
}
