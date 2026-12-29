import type { Metadata } from "next";
import Link from "next/link";
import { DrawList } from "@/components/draw-list";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth/require-user";
import type { MyActivity } from "@/lib/play/state";
import { createClient } from "@/lib/supabase/server";
import { formatTaipei } from "@/lib/time";

export const metadata: Metadata = { title: "我的抽獎" };

export default async function MyDrawsPage() {
  const user = await requireUser("/my-draws");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_draws");
  if (error) throw new Error(`讀取抽獎紀錄失敗：${error.message}`);
  const activities = data as MyActivity[];

  return (
    <>
      <SiteHeader user={user} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
        <h1 className="text-3xl font-black">我的抽獎</h1>
        {activities.length === 0 && (
          <p className="card p-6">還沒有參加過活動。掃描建立者的 QR code 就能加入。</p>
        )}
        {activities.map((activity) => (
          <section key={activity.machine_id} aria-labelledby={activity.machine_id} className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id={activity.machine_id} className="min-w-0 text-xl font-black break-words">{activity.title}</h2>
              <Link href={`/play/${activity.machine_id}`} className="btn btn-red">前往活動</Link>
            </div>
            {activity.draws.length > 0 ? <DrawList draws={activity.draws} /> : <p className="mt-2 text-muted">還沒有抽獎紀錄。</p>}
            <p className="mt-2 text-sm text-muted">
              活動到 {formatTaipei(activity.ends_at)}，紀錄保留到 {formatTaipei(activity.delete_at)}
            </p>
          </section>
        ))}
      </main>
    </>
  );
}
