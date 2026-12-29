import Link from "next/link";
import { GachaMachine } from "@/components/gacha/gacha-machine";
import { SiteHeader } from "@/components/site-header";
import { getCurrentUser } from "@/lib/auth/require-user";

export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <>
      <SiteHeader user={user} />
      <main className="dotted-sun flex flex-1 items-center">
        <div className="mx-auto grid w-full max-w-5xl items-center gap-8 px-5 py-10 md:grid-cols-2 md:py-16">
          <GachaMachine className="mx-auto w-56 sm:w-72 md:order-2 md:w-88" />
          <div className="text-center md:text-left">
            <h1 className="text-4xl leading-tight font-black text-balance sm:text-5xl">
              做一台自己的轉蛋機
            </h1>
            <p className="mx-auto mt-4 max-w-md text-lg text-pretty md:mx-0">
              設定獎項和數量，用 QR code 邀請朋友或同事來抽，誰抽到什麼一目了然。
            </p>
            <Link href={user ? "/dashboard" : "/login"} className="btn btn-red mt-6 min-h-13 px-8 text-lg">
              {user ? "前往我的轉蛋機" : "登入開始使用"}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
