import type { Metadata } from "next";
import Link from "next/link";
import { loginPath, safeNextPath } from "@/lib/auth/safe-next-path";

export const metadata: Metadata = { title: "登入未完成" };

export default async function AuthErrorPage({
  searchParams,
}: PageProps<"/auth/error">) {
  const next = safeNextPath((await searchParams).next);

  return (
    <main className="dotted-sun flex flex-1 items-center px-4 py-12">
      <div className="card mx-auto flex w-full max-w-sm flex-col gap-5 p-6">
      <h1 className="text-3xl font-black">登入未完成</h1>
      <p className="text-muted">
        你可能取消了登入，或登入連結已經失效。請用同一個瀏覽器再試一次。
      </p>
      <Link href={loginPath(next)} className="btn btn-red">
        重新登入
      </Link>
      </div>
    </main>
  );
}
