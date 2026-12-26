export const DEFAULT_NEXT_PATH = "/dashboard";

const BASE = "http://internal.invalid";
const MAX_LENGTH = 2048;
const MAX_DECODES = 3;

function looksUnsafe(value: string) {
  // 瀏覽器會把反斜線視為斜線，並忽略部分控制字元
  return value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value);
}

/** 登入後的返回網址只接受站內相對路徑，其他一律改用預設頁。 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_LENGTH) {
    return DEFAULT_NEXT_PATH;
  }
  if (!value.startsWith("/")) return DEFAULT_NEXT_PATH;

  try {
    // 逐層解碼檢查，擋下 /%2Fevil.com、/%255Cevil.com 等變形
    let decoded = value;
    for (let i = 0; i <= MAX_DECODES; i++) {
      if (looksUnsafe(decoded)) return DEFAULT_NEXT_PATH;
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      if (i === MAX_DECODES) return DEFAULT_NEXT_PATH;
      decoded = next;
    }

    const url = new URL(value, BASE);
    // 正規化後可能變成 //evil.com，例如 /.//evil.com
    if (url.origin !== BASE || url.pathname.startsWith("//")) {
      return DEFAULT_NEXT_PATH;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return DEFAULT_NEXT_PATH;
  }
}

export function loginPath(nextPath: string) {
  return `/login?next=${encodeURIComponent(safeNextPath(nextPath))}`;
}
