import Link from "next/link";
import type { CurrentUser } from "@/lib/auth/require-user";

const BRAND = "DIY 線上轉蛋機";
const brandClass = "text-xl font-black tracking-wide sm:text-2xl";

export function SiteHeader({
  user,
  children,
  fullPageNavigation = false,
}: {
  user: CurrentUser | null;
  children?: React.ReactNode;
  /** 編輯頁使用整頁換頁，離開前瀏覽器才會提醒尚未儲存 */
  fullPageNavigation?: boolean;
}) {
  return (
    <header className="dotted-red text-white">
      <div className="awning" />
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4">
        {fullPageNavigation ? (
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/" className={brandClass}>{BRAND}</a>
        ) : (
          <Link href="/" className={brandClass}>{BRAND}</Link>
        )}
        {user ? (
          <div className="flex min-w-0 max-w-full items-center gap-3">
            <p className="min-w-0 truncate text-sm font-bold" title={user.email ?? undefined}>
              {user.email}
            </p>
            <form action="/auth/signout" method="post">
              <button type="submit" className="btn btn-sun">登出</button>
            </form>
          </div>
        ) : (
          <Link href="/login" className="btn btn-sun">登入</Link>
        )}
      </div>
      {user && (
        <nav aria-label="主選單" className="mx-auto flex w-full max-w-5xl gap-6 px-4 pb-2 font-bold">
          {[["/dashboard", "我的轉蛋機"], ["/my-draws", "我的抽獎"]].map(([href, text]) =>
            fullPageNavigation ? (
              <a key={href} href={href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{text}</a>
            ) : (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{text}</Link>
            ),
          )}
        </nav>
      )}
      {children && <div className="mx-auto w-full max-w-5xl px-4 pt-2">{children}</div>}
    </header>
  );
}
