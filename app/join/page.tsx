import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";
import { readEntryPass } from "@/lib/play/entry-pass";
import { joinNotice } from "@/lib/play/messages";
import { createClient } from "@/lib/supabase/server";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "加入活動" };

type EntryPass = {
  error_code?: string;
  joined_machine_id?: string;
  title?: string;
  description?: string;
};

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="dotted-sun flex flex-1 items-center px-4 py-12">
      <div className="card mx-auto flex w-full max-w-sm flex-col gap-5 p-6">{children}</div>
    </main>
  );
}

function JoinProblem({ code }: { code: string }) {
  const { title, body } = joinNotice(code);
  return (
    <Card>
      <h1 className="text-3xl font-black">{title}</h1>
      <p>{body}</p>
      {code === "OWNER_CANNOT_DRAW" ? (
        <Link href="/dashboard" className="btn btn-red">回到我的轉蛋機</Link>
      ) : (
        <>
          <p className="text-sm text-muted">之前加入過的話，不必重新掃碼。</p>
          <Link href="/my-draws" className="btn btn-plain">查看我參加的活動</Link>
        </>
      )}
    </Card>
  );
}

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const { error } = await searchParams;
  if (typeof error === "string") return <JoinProblem code={error} />;

  // 先確認有憑證，才不會登入完才發現要重新掃碼
  const passId = await readEntryPass();
  if (!passId) return <JoinProblem code="PASS_EXPIRED" />;
  const user = await requireUser("/join");

  const supabase = await createClient();
  const { data, error: failure } = await supabase.rpc("get_entry_pass", { p_pass_id: passId });
  if (failure) throw new Error(`讀取入場憑證失敗：${failure.message}`);
  const pass = data as EntryPass;
  if (pass.joined_machine_id) redirect(`/play/${pass.joined_machine_id}`);
  if (pass.error_code) return <JoinProblem code={pass.error_code} />;

  return (
    <Card>
      <div>
        <p className="font-bold text-muted">你要加入的活動</p>
        <h1 className="text-3xl font-black break-words">{pass.title}</h1>
      </div>
      {pass.description && <p className="break-words whitespace-pre-line">{pass.description}</p>}
      <p className="text-sm break-words text-muted">以 {user.email} 登入</p>
      <JoinForm initialName={[...(user.name ?? "")].slice(0, 30).join("")} />
    </Card>
  );
}
