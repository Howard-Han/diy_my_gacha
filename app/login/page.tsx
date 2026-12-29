import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CopyLink } from "@/components/copy-link";
import { getCurrentUser } from "@/lib/auth/require-user";
import { loginPath, safeNextPath } from "@/lib/auth/safe-next-path";
import { detectInAppBrowser } from "@/lib/play/in-app-browser";
import { GoogleSignInButton } from "./google-sign-in-button";

export const metadata: Metadata = { title: "登入" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next);

  const inApp = detectInAppBrowser((await headers()).get("user-agent") ?? "");

  return (
    <main className="dotted-sun flex flex-1 items-center px-4 py-12">
      <div className="card mx-auto flex w-full max-w-sm flex-col gap-5 p-6">
      <h1 className="text-3xl font-black">登入</h1>
      <p className="text-muted">
        請使用 Google 帳號登入，完成後會回到你剛才的頁面。
      </p>
      <GoogleSignInButton next={next} />
      {inApp && (
        <div className="flex flex-col gap-3 rounded-xl bg-blush p-4 text-sm">
          <p className="font-bold">Google 可能不允許在 App 內建的瀏覽器登入。如果登入失敗：</p>
          {/* 入場憑證存在這個瀏覽器，換瀏覽器後必須重新掃碼 */}
          {next === "/join" ? <p>請用手機相機重新掃描 QR code。</p> : (
            <>
              <p>請用 Safari 或 Chrome 開啟這個連結。</p>
              <CopyLink path={`${loginPath(next)}&openExternalBrowser=1`} />
            </>
          )}
        </div>
      )}
      </div>
    </main>
  );
}
