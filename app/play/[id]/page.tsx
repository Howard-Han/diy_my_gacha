import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth/require-user";
import type { PlayState } from "@/lib/play/state";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import { PlayScreen } from "./play-screen";

export const metadata: Metadata = { title: "抽獎" };

export default async function PlayPage({ params }: PageProps<"/play/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/play/${id}`);
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_play_state", { p_machine_id: id });
  if (error && error.message !== "NOT_JOINED") throw new Error(`讀取活動失敗：${error.message}`);

  return (
    <>
      <SiteHeader user={user} />
      {error ? (
        <main className="flex flex-1 items-center px-4 py-12">
          <div className="card mx-auto flex w-full max-w-sm flex-col gap-5 p-6">
            <h1 className="text-3xl font-black">你還沒加入這個活動</h1>
            <p>請掃描建立者的 QR code 加入。如果之前加入過，請確認登入的是同一個 Google 帳號。</p>
            <Link href="/my-draws" className="btn btn-plain">查看我參加的活動</Link>
          </div>
        </main>
      ) : (
        <PlayScreen initial={data as PlayState} />
      )}
    </>
  );
}
