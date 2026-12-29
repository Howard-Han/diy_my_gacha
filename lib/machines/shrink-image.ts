import { MAX_IMAGE_BYTES } from "./images";

/** 與伺服器輸出的最長邊相同，先縮小不會再損失畫質 */
const MAX_SIDE = 800;
/** 避免解碼過大的檔案讓手機當機 */
const MAX_SOURCE_BYTES = 50 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 超過上傳上限的圖片先在瀏覽器縮小；失敗時回傳原因。伺服器仍會重新檢查。 */
export async function shrinkImage(file: File): Promise<{ file: Blob } | { error: string }> {
  if (file.size <= MAX_IMAGE_BYTES) return { file };
  if (!TYPES.includes(file.type)) return { error: "只接受 JPG、PNG 或 WebP 圖片。" };
  if (file.size > MAX_SOURCE_BYTES) return { error: "這張圖片太大了，請換一張 50 MB 以下的圖片。" };

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { error: "無法讀取這張圖片，請換一張。" };
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return { error: "無法縮小這張圖片，請換一張 2 MB 以下的圖片。" };
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    // Safari 不支援輸出 WebP，會自動改用 PNG；兩者都保留透明背景
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
    if (!blob || blob.size > MAX_IMAGE_BYTES) {
      return { error: "無法縮小這張圖片，請換一張 2 MB 以下的圖片。" };
    }
    return { file: blob };
  } finally {
    bitmap.close();
  }
}
