"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { type DraftErrors, type DraftForm, toPayload, validateDraft } from "@/lib/machines/draft";
import { errorMessage } from "@/lib/machines/errors";
import { PRIZE_IMAGE_BUCKET } from "@/lib/machines/images";
import { createClient } from "@/lib/supabase/server";

// Server Action 可被直接呼叫，因此每個都要自行驗證身分；擁有權由資料庫檢查。

export async function createMachine() {
  await requireUser("/dashboard");
  const supabase = await createClient();
  const { data, error } = await supabase.from("machines").insert({}).select("id").single();
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  redirect(`/machines/${data.id}/edit`);
}

export async function copyMachine(formData: FormData) {
  await requireUser("/dashboard");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("copy_machine", {
    p_machine_id: String(formData.get("id")),
  });
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);
  redirect(`/machines/${data}/edit`);
}

export type SaveResult = { errors?: DraftErrors; message?: string };

async function save(id: string, form: DraftForm, forPublish: boolean): Promise<SaveResult> {
  const errors = validateDraft(form, forPublish, Date.now());
  if (Object.keys(errors).length > 0) return { errors };

  const { settings, prizes } = toPayload(form);
  const supabase = await createClient();
  const { data: unusedImages, error } = await supabase.rpc("save_draft", {
    p_machine_id: id,
    p_settings: settings,
    p_prizes: prizes,
  });
  if (error) return { message: errorMessage(error.message) };
  if (unusedImages.length > 0) {
    // 刪除失敗只會留下沒人引用的檔案，不影響儲存結果
    const removal = await supabase.storage.from(PRIZE_IMAGE_BUCKET).remove(unusedImages);
    if (removal.error) console.error("清除舊圖片失敗", removal.error.message);
  }
  return {};
}

export async function saveDraft(id: string, form: DraftForm): Promise<SaveResult> {
  await requireUser("/dashboard");
  const result = await save(id, form, false);
  revalidatePath("/dashboard");
  return result;
}

export async function publishDraft(id: string, form: DraftForm): Promise<SaveResult> {
  await requireUser("/dashboard");
  const saved = await save(id, form, true);
  if (saved.errors || saved.message) return saved;

  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_machine", { p_machine_id: id });
  if (error) return { message: errorMessage(error.message) };
  revalidatePath("/dashboard");
  redirect("/dashboard?notice=published");
}
