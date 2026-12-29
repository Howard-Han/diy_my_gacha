import "server-only";
import { cookies } from "next/headers";
import { isUuid } from "@/lib/uuid";

/** 入場憑證只在加入頁使用，因此限制 cookie 的路徑。 */
export const ENTRY_PASS_COOKIE = { name: "entry_pass", path: "/join" } as const;

export async function readEntryPass(): Promise<string | null> {
  const value = (await cookies()).get(ENTRY_PASS_COOKIE.name)?.value;
  return value && isUuid(value) ? value : null;
}
