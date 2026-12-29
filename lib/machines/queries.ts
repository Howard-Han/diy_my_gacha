import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import { type DraftForm, fromRow } from "./draft";
import { type StatusLabel, statusLabel } from "./status";

export type MachineSummary = {
  id: string;
  title: string;
  status: string;
  endsAt: string | null;
  total: number;
  drawn: number;
  label: StatusLabel;
};

export async function listMachines(ownerId: string): Promise<MachineSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("machines")
    .select("id, title, status, starts_at, ends_at, ended_at, prizes(quantity), draws(count)")
    .eq("owner_id", ownerId)
    .is("draws.voided_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`讀取轉蛋機失敗：${error.message}`);

  const now = Date.now();
  return data.map((machine) => {
    const total = machine.prizes.reduce((sum, prize) => sum + prize.quantity, 0);
    const drawn = machine.draws[0]?.count ?? 0;
    return {
      id: machine.id,
      title: machine.title,
      status: machine.status,
      endsAt: machine.ended_at ?? machine.ends_at,
      total,
      drawn,
      label: statusLabel(machine, total - drawn, now),
    };
  });
}

/** 不存在、不是自己的，或網址格式錯誤時都回傳 null。 */
export async function getDraft(
  id: string,
  ownerId: string,
): Promise<{ status: string; form: DraftForm } | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("machines")
    .select(
      `status, title, description, draws_per_person, allow_owner_draw, qr_ttl_minutes, starts_at, ends_at,
       prizes(id, name, quantity, image_path, is_consolation)`,
    )
    .eq("id", id)
    .eq("owner_id", ownerId)
    .order("sort_order", { referencedTable: "prizes" })
    .maybeSingle();
  if (error) throw new Error(`讀取轉蛋機失敗：${error.message}`);
  return data && { status: data.status, form: fromRow(data) };
}

export type QrMachine = { title: string; status: string; startsAt: string | null; endsAt: string | null };

export async function getQrMachine(id: string, ownerId: string): Promise<QrMachine | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("machines")
    .select("title, status, starts_at, ends_at")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error(`讀取轉蛋機失敗：${error.message}`);
  return data && { title: data.title, status: data.status, startsAt: data.starts_at, endsAt: data.ends_at };
}
