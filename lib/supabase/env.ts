// NEXT_PUBLIC_ 變數必須以完整名稱存取，打包時才會被代換。
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function supabaseEnv() {
  if (!url || !publishableKey) {
    throw new Error("缺少 Supabase 環境變數，請依 .env.example 建立 .env.local");
  }
  return { url, publishableKey };
}
