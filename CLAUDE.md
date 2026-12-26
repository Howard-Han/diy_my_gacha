# DIY 線上轉蛋機

詳細規格見 SPEC.md；規格未寫明的決定見 DECISIONS.md。一次只做 SPEC 第 10 節的一個階段，驗收後停下來等確認。

@AGENTS.md

## 常用指令

- `npm run db:start`／`db:stop`／`db:status`：本機 Supabase（需先開啟 Docker）
- `npm run dev`：開發伺服器，請用 http://localhost:3000，不要用 127.0.0.1
- `npm run lint`、`npm run typecheck`、`npm test`、`npm run build`
- `npm run test:db`：資料庫測試，需先啟動本機 Supabase
- `npm run db:migrate`：套用新的 migration；之後執行 `npm run db:types` 更新型別
- `npm run test:e2e`：需先執行 `npm run build` 並啟動本機 Supabase

## 開發約定

- 介面用繁體中文（台灣），手機優先，最小寬度 360 px。
- 新增資料表要啟用 RLS 並明確授權；新增函式要先 `revoke execute ... from public, anon, authenticated` 再授權。
- 資料庫函式的鎖定順序：頻率計數 → `machines` → 其他資料表。
- 資料庫變更一律寫成 `supabase/migrations/`，不直接改雲端後台。
- 不要求使用者把金鑰貼到對話；新增變數時更新 `.env.example`。
- 受保護頁面各自呼叫 `requireUser()`；`proxy.ts` 只更新 session。
- Next.js、Supabase Auth 的寫法先查官方文件。

## 安全規則（SPEC 第 6 節，不可妥協）

1. 抽獎結果只能由資料庫函式產生。前端不得傳入獎項、籤號、使用者 ID 或機率。
2. 所有資料表啟用 RLS。前端角色不得直接寫入 `tickets`、`entry_tokens`、`entry_passes`、`participants`、`draws`、`audit_logs`。
3. `tickets`、`entry_tokens`、`entry_passes` 不開放前端讀取，建立者也不例外。
4. `security definer` 函式要固定 `search_path`、自行檢查 `auth.uid()` 和擁有權，並撤銷 `public`／`anon` 的執行權，再逐一授權。
5. Supabase secret key 只能用於伺服器端的刪除帳號和每日清除排程，不得出現在前端或 `NEXT_PUBLIC_` 變數。
6. 伺服器端用 `getClaims()` 或 `getUser()` 判斷身分，不可只信任 `getSession()`。
7. 登入後的返回網址一律經過 `safeNextPath()`，只允許站內相對路徑。
8. token 驗證、加入、抽獎要有頻率限制，不要只靠 IP。
9. 圖片要檢查實際檔案類型，不接受 SVG。
10. 匯出 CSV 時處理開頭為 `=`、`+`、`-`、`@` 的內容，並使用 UTF-8 BOM。
