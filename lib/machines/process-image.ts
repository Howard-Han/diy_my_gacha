import "server-only";
import sharp from "sharp";

const ALLOWED = new Set(["jpeg", "png", "webp"]);

/**
 * 實際解碼檔案內容，不看副檔名或瀏覽器宣稱的類型；不合格時回傳 null。
 * 重新輸出為 WebP，同時移除拍攝地點等中繼資料。
 */
export async function processPrizeImage(input: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(input, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!format || !ALLOWED.has(format)) return null;
    return await image
      .rotate() // 依 EXIF 轉正
      .resize(800, 800, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}
