import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "我的轉蛋機" };

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-line pb-5">
        <div className="min-w-0">
          {user.name && <p className="font-bold break-words">{user.name}</p>}
          <p className="text-sm break-all text-muted">{user.email}</p>
        </div>
        <form action="/auth/signout" method="post">
          <button type="submit" className="btn-secondary">
            登出
          </button>
        </form>
      </header>
      <h1 className="text-3xl font-black">我的轉蛋機</h1>
      <p className="text-muted">你已成功登入。建立轉蛋機的功能尚未開放。</p>
    </main>
  );
}
