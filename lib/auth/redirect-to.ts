import "server-only";
import { NextResponse } from "next/server";

/** 使用相對 Location，不依賴 Host 標頭，因此不會導向站外。 */
export function redirectTo(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
}
