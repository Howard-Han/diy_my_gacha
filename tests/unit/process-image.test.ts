import sharp from "sharp";
import { expect, it } from "vitest";
import { processPrizeImage } from "@/lib/machines/process-image";

const picture = () => sharp({ create: { width: 1200, height: 600, channels: 3, background: "red" } });

it.each(["jpeg", "png", "webp"] as const)("接受 %s，縮小並轉為 WebP", async (format) => {
  const output = await processPrizeImage(await picture().toFormat(format).toBuffer());
  const { format: result, width, height } = await sharp(output!).metadata();
  expect([result, width, height]).toEqual(["webp", 800, 400]);
});

it("移除拍攝資訊", async () => {
  const input = await picture().withExif({ IFD0: { Copyright: "secret" } }).jpeg().toBuffer();
  expect((await sharp(input).metadata()).exif).toBeDefined();
  expect((await sharp((await processPrizeImage(input))!).metadata()).exif).toBeUndefined();
});

it.each([
  ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>')],
  ["HTML", Buffer.from("<html><script>alert(1)</script></html>")],
  ["只有 PNG 檔頭", Buffer.from("89504e470d0a1a0a00000000", "hex")],
  ["空檔案", Buffer.alloc(0)],
])("拒絕 %s", async (_, input) => {
  expect(await processPrizeImage(input)).toBeNull();
});

it("拒絕 GIF", async () => {
  expect(await processPrizeImage(await picture().gif().toBuffer())).toBeNull();
});
