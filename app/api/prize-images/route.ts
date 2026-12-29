import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/require-user";
import { MAX_IMAGE_BYTES, PRIZE_IMAGE_BUCKET } from "@/lib/machines/images";
import { processPrizeImage } from "@/lib/machines/process-image";
import { createClient } from "@/lib/supabase/server";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "請重新登入後再上傳。");

  const tooLarge = () => fail(413, "圖片最大 2 MB。");
  // 先看宣告的大小，避免讀入過大的內容；預留表單格式的額外長度
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES + 10_000) return tooLarge();
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return fail(400, "沒有收到圖片。");
  if (file.size > MAX_IMAGE_BYTES) return tooLarge();

  const image = await processPrizeImage(Buffer.from(await file.arrayBuffer()));
  if (!image) return fail(415, "只接受 JPG、PNG 或 WebP 圖片。");

  const path = `${user.id}/${randomUUID()}.webp`;
  const supabase = await createClient();
  const { error } = await supabase.storage
    .from(PRIZE_IMAGE_BUCKET)
    .upload(path, image, { contentType: "image/webp", cacheControl: "31536000" });
  if (error) {
    console.error("圖片上傳失敗", error.message);
    return fail(502, "圖片上傳失敗，請再試一次。");
  }
  return NextResponse.json({ path });
}
