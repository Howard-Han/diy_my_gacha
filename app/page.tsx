import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/require-user";

export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-5 py-16 text-center">
      <div
        aria-hidden
        className="size-28 rotate-12 overflow-hidden rounded-full border-4 border-ink bg-white"
      >
        <div className="h-1/2 border-b-4 border-ink bg-berry" />
      </div>
      <h1 className="text-4xl font-black text-balance sm:text-5xl">
        做一台自己的轉蛋機
      </h1>
      <p className="max-w-md text-lg text-pretty text-muted">
        設定獎項和數量，用 QR code 邀請朋友或同事來抽，誰抽到什麼一目了然。
      </p>
      <Link href={user ? "/dashboard" : "/login"} className="btn-primary">
        {user ? "前往我的轉蛋機" : "登入開始使用"}
      </Link>
    </main>
  );
}
