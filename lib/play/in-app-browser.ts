/** Google 可能拒絕在 App 內建瀏覽器登入；LINE 另有參數可直接開啟外部瀏覽器。 */
export type InAppBrowser = "line" | "other" | null;

const OTHER_APPS =
  /FBAN|FBAV|FB_IAB|Instagram|Barcelona|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Pinterest\/|; wv\)/i;

export function detectInAppBrowser(userAgent: string): InAppBrowser {
  if (/\bLine\/\d/i.test(userAgent)) return "line";
  if (OTHER_APPS.test(userAgent)) return "other";
  // iOS 的 App 內建瀏覽器通常沒有 Safari 字樣，正式瀏覽器（含 Chrome）都有
  if (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent)) return "other";
  return null;
}
