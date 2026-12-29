import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CopyLink } from "@/components/copy-link";
import { detectInAppBrowser } from "@/lib/play/in-app-browser";

export const metadata: Metadata = { title: "請換瀏覽器開啟" };

export default async function OpenInBrowserPage({ searchParams }: PageProps<"/open-in-browser">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !/^[\w-]{16,64}$/.test(token)) redirect("/join?error=QR_INVALID");

  const path = `/j/${token}?openExternalBrowser=1`;
  const inLine = detectInAppBrowser((await headers()).get("user-agent") ?? "") === "line";

  return (
    <main className="dotted-sun flex flex-1 items-center px-4 py-12">
      <div className="card mx-auto flex w-full max-w-sm flex-col gap-5 p-6">
        <h1 className="text-3xl font-black">請用 Safari 或 Chrome 開啟</h1>
        <p>你正在使用 App 內建的瀏覽器，Google 可能不允許在這裡登入。</p>
        {/* LINE 看到 openExternalBrowser=1 會改用手機的瀏覽器開啟 */}
        {inLine && <a href={path} className="btn btn-red">用手機瀏覽器開啟</a>}
        <CopyLink path={path} />
        <p className="text-sm text-muted">也可以直接用手機相機重新掃描 QR code。</p>
        <a href={`/j/${token}?stay=1`} className="inline-flex min-h-11 items-center justify-center font-bold underline">
          仍要在這裡繼續
        </a>
      </div>
    </main>
  );
}
