import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/require-user";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { GoogleSignInButton } from "./google-sign-in-button";

export const metadata: Metadata = { title: "登入" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-5 px-5 py-16">
      <h1 className="text-3xl font-black">登入</h1>
      <p className="text-muted">
        請使用 Google 帳號登入，完成後會回到你剛才的頁面。
      </p>
      <GoogleSignInButton next={next} />
    </main>
  );
}
