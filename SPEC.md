# DIY 線上轉蛋機：第一版規格書

## 0. 給 Claude Code 的工作規則

1. 先讀完整份文件，再依第 10 節的階段開發。**一次只做一個階段**，通過驗收後停下來，回報結果並等我確認。
2. 第 1 節「不做」的項目不要實作，也不要預留複雜架構。
3. 規格有矛盾或缺漏時先問我。小型 UI 細節可自行決定，並記在 `DECISIONS.md`。
4. 套件使用目前的穩定版。Next.js、Supabase Auth 的寫法請先查官方文件，不要只憑記憶。
5. 不要要求我把金鑰貼到對話中。請建立 `.env.example`，由我自行填寫 `.env.local`。
6. 資料庫變更一律寫成 migration，不要直接在雲端後台修改。
7. 第一階段請建立精簡的 `CLAUDE.md`，寫入常用指令、第 6 節的安全規則，以及「詳細規格見 SPEC.md」。

## 1. 產品範圍

**一句話說明：** 建立者登入後設定自己的轉蛋機，用 QR code 邀請朋友或同事來抽，並在後台看到誰抽到什麼。

**使用情境：** 朋友聚會、公司活動。單場約 5 至 300 人，多半用手機操作，常會在短時間內同時抽。

**介面語言：** 繁體中文（台灣）。時間以 `Asia/Taipei` 顯示，資料庫存 `timestamptz`。

### 第一版要做
- Google 登入（建立者與抽獎者都要登入）
- 建立轉蛋機，設定獎項、數量、每人可抽次數和活動時間
- 固定數量、抽完為止
- 會定時更換的 QR code，以及投影用全螢幕頁
- 伺服器端抽獎、轉蛋動畫、我的抽獎結果
- 建立者後台：即時紀錄、兌獎、作廢、匯出 CSV

### 第一版不做
- 任何金流、點數、付費抽獎
- 一番賞選籤、最後賞、十連抽
- 一次性抽獎碼、LINE 登入、限定公司信箱網域
- 公開的機台列表或搜尋、多人共同管理、原生 App

## 2. 角色

| 角色 | 可以做的事 |
|---|---|
| 訪客 | 看首頁、掃 QR、登入 |
| 抽獎者 | 加入活動、抽獎、看自己的結果 |
| 建立者 | 管理自己的機台、看該機台所有紀錄 |

同一帳號可以同時是建立者和抽獎者。建立者預設**不能**抽自己的機台，可用 `allow_owner_draw` 開啟；開啟後同樣要掃 QR 加入。

## 3. 核心流程

### 3.1 建立
1. 登入後按「建立轉蛋機」，產生草稿。
2. 填寫基本設定與獎項。頁面顯示總數量，以及「依每人 N 次，最多可供幾人抽滿」。
3. 草稿可「試抽」。試抽不寫入資料庫，畫面明確標示「測試」。
4. 按「發布」，確認後依獎項數量產生籤（`tickets`），並鎖定獎項。
5. 進入 QR 頁，開始邀請。

### 3.2 加入與抽獎
1. 掃描 QR，開啟 `/j/{token}?openExternalBrowser=1`。
2. 伺服器驗證 token，換成 **15 分鐘有效、只能用一次的入場憑證**，存入 httpOnly、Secure、SameSite=Lax cookie。因此登入途中 QR 剛好更換，也不會被擋下。
3. 未登入者以 Google 登入，完成後回到加入頁。
4. 確認顯示名稱（預填 Google 名稱，可修改），並看到告知文字：「建立者會看到你的顯示名稱、Google 信箱和抽獎結果。」
5. 加入後進入抽獎頁。**已加入者可隨時回來，不必重新掃碼；活動結束後仍可查看自己的結果和兌獎碼，但不能再抽，直到資料依第 9 節刪除。**
6. 按「轉」：伺服器先決定並儲存結果，前端收到後才播放動畫。
7. 顯示獎項和兌獎碼。重新整理、清除 cookie 後重新登入，或換裝置登入同一帳號，都看到相同結果和剩餘次數。

### 3.3 兌獎
抽獎者出示結果頁的 6 碼兌獎碼；建立者在後台搜尋名稱或兌獎碼，標記「已兌獎」。誤按可以取消。

## 4. 業務規則

### 4.1 欄位限制

| 項目 | 規則 |
|---|---|
| 活動名稱 | 必填，1–50 字 |
| 說明 | 選填，最多 500 字，純文字 |
| 每人可抽次數 | 1–20，預設 1 |
| 開始時間 | 預設為發布當下 |
| 結束時間 | 必填，晚於開始時間，最長 30 天 |
| QR 有效時間 | 1、5、10、30、60 分鐘或「整場有效」，預設 10 分鐘 |
| 獎項 | 1–30 種，名稱 1–50 字，每種數量 1–500 |
| 總籤數 | 最多 1,000 |
| 獎項圖片 | 選填，JPG／PNG／WebP，最大 2 MB |
| 顯示名稱 | 1–30 字 |
| 每人機台數 | 最多 20 台，含草稿 |

「銘謝惠顧」是一種獎項，以 `is_consolation = true` 標記，不產生兌獎動作。

### 4.2 狀態

儲存的狀態為 `draft`、`active`、`paused`、`ended`。

- `draft → active`：發布，不能退回草稿。
- `active ↔ paused`：暫停期間不能加入或抽獎。
- `active / paused → ended`：手動結束，不能復原。
- 「尚未開始」「已截止」由伺服器時間判斷，「已抽完」由剩餘籤數判斷，三者都不另存狀態。

### 4.3 發布後可修改的內容
- **可以：** 說明、QR 有效時間、延後結束時間（仍受 30 天上限）、追加新獎項或增加既有數量。
- **不可以：** 刪除獎項、減少數量、修改獎項名稱或圖片、修改每人次數。
- 追加獎項要寫入 `audit_logs`，抽獎頁顯示「建立者於 {時間} 追加了獎項」。

### 4.4 機率
每張未抽出的籤機會相等。抽獎頁顯示每個獎項的「剩餘／總數」和目前機率（剩餘數 ÷ 總剩餘數）。

### 4.5 作廢
- 建立者可以作廢一筆尚未兌獎的紀錄，必須填寫原因。
- 作廢後該籤回到池中，抽獎者恢復一次機會；原紀錄保留並標示「已作廢」。
- 已兌獎者要先取消兌獎才能作廢。

### 4.6 QR code
- token 至少有 128 bits 隨機性，不能從 token 推得機台 ID。
- 到期時投影頁自動換新並顯示倒數。頁面沒開著時，下次開啟再產生。
- 建立者可以「立即更換」，舊 QR 馬上失效。
- 更換 QR 不影響已加入的人，也不影響已取得的入場憑證。
- 「整場有效」的 token 到活動結束時間為止，適合印出來張貼。延長活動時，目前這種 token 的期限也要跟著延長。

## 5. 頁面

| 路徑 | 內容 |
|---|---|
| `/` | 產品介紹、登入、建立按鈕 |
| `/dashboard` | 我的機台、狀態、已抽／總數；可複製既有機台成新草稿 |
| `/machines/[id]/edit` | 基本設定、獎項、試抽、發布 |
| `/machines/[id]` | 後台：統計、紀錄、參加者、兌獎、作廢、匯出、暫停、結束 |
| `/machines/[id]/qr` | 全螢幕 QR、活動名稱、倒數、立即更換 |
| `/j/[token]` | 驗證 QR 並換取入場憑證 |
| `/join` | 登入後確認名稱與告知文字 |
| `/play/[id]` | 轉蛋機、剩餘次數、獎項與機率、我的結果 |
| `/my-draws` | 我參加過的活動和結果 |
| `/account` | 刪除帳號 |
| `/privacy`、`/terms` | 隱私與使用條款 |

### 畫面要求
- 手機優先，最小寬度 360 px；後台也要能用手機操作。
- 轉蛋動畫約 2–4 秒，可以跳過；系統設定「減少動態效果」時直接顯示結果。
- 音效預設關閉。
- 視覺原創，不使用既有動漫角色、品牌標誌或「一番賞」官方素材。
- 以下狀態都要有明確說明和下一步：QR 失效、入場憑證過期、尚未開始、暫停、已截止、已抽完、次數用完、網路中斷。

### 內建瀏覽器
Google 登入可能拒絕在 App 內建瀏覽器執行，台灣使用者又常用 LINE 掃碼：
- QR 網址帶上 LINE 支援的 `openExternalBrowser=1`，請先查 LINE 官方文件確認。
- 偵測到其他內建瀏覽器時，顯示「請用 Safari 或 Chrome 開啟」和複製連結按鈕。
- 必須在 iPhone 和 Android 上實機測試。

## 6. 安全規則（不可妥協）

1. 抽獎結果只能由資料庫函式產生。前端不得傳入獎項、籤號、使用者 ID 或機率。
2. 所有資料表啟用 RLS。前端角色不得直接寫入 `tickets`、`entry_tokens`、`entry_passes`、`participants`、`draws`、`audit_logs`。
3. `tickets`、`entry_tokens`、`entry_passes` 不開放前端直接讀取，建立者也不例外。
4. `security definer` 函式要固定 `search_path`、自行檢查 `auth.uid()` 和擁有權，並撤銷 `public`／`anon` 的執行權，再逐一授權。
5. Supabase secret key 只能用於伺服器端的刪除帳號和每日清除排程（第 9 節），不得出現在前端或 `NEXT_PUBLIC_` 變數。
6. 伺服器端判斷身分時，必須使用會驗證 JWT 的方法，不可只信任 `getSession()`。
7. 登入後的返回網址只允許站內相對路徑。
8. 對 token 驗證、加入、抽獎設定合理的頻率限制。不要只靠 IP，因為同一場活動的人常共用網路。
9. 圖片要檢查實際檔案類型，不接受 SVG。
10. 匯出 CSV 時，處理開頭為 `=`、`+`、`-`、`@` 的內容，避免試算表公式注入；使用 UTF-8 BOM，讓 Excel 正確顯示中文。

**已知限制：** 一個人可以用多個 Google 帳號重複抽。第一版不自動阻擋，建立者可從姓名與信箱辨識，再作廢紀錄或封鎖參加者。後台要說明這一點。

## 7. 技術

- Next.js（App Router）、TypeScript strict、Tailwind CSS
- Supabase：Postgres、Auth（Google）、Storage、Realtime
- 部署：Vercel
- 測試：Vitest、Playwright、本機 Supabase（需要 Docker）

抽獎等交易邏輯放在 Postgres 函式。不要另外建立後端服務或引入 Redis。

## 8. 資料模型

以下為核心結構。請拆成 migration，並補上 RLS、權限、`updated_at` 和其餘 4.1 節的檢查條件。

```sql
create table public.machines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  description text not null default '' check (char_length(description) <= 500),
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'ended')),
  draws_per_person int not null default 1 check (draws_per_person between 1 and 20),
  allow_owner_draw boolean not null default false,
  qr_ttl_minutes int default 10 check (qr_ttl_minutes in (1, 5, 10, 30, 60)),
  starts_at timestamptz,
  ends_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check (status = 'draft' or (starts_at is not null and ends_at is not null)),
  check (ends_at > starts_at and ends_at <= starts_at + interval '30 days')
);
-- qr_ttl_minutes 為 null 代表整場有效

create table public.prizes (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  image_path text,
  quantity int not null check (quantity between 1 and 500),
  is_consolation boolean not null default false,
  sort_order int not null default 0
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  prize_id uuid not null references public.prizes(id) on delete cascade
);
create index tickets_machine_idx on public.tickets(machine_id);

create table public.entry_tokens (
  token text primary key,
  machine_id uuid not null references public.machines(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table public.entry_passes (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 30),
  email text,
  blocked_at timestamptz,
  joined_at timestamptz not null default now(),
  unique (machine_id, user_id)
);

create table public.draws (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  prize_id uuid not null references public.prizes(id) on delete cascade,
  request_id uuid not null,
  redeem_code text not null,
  drawn_at timestamptz not null default clock_timestamp(),
  redeemed_at timestamptz,
  voided_at timestamptz,
  void_reason text,
  unique (participant_id, request_id),
  unique (machine_id, redeem_code),
  check (voided_at is null or redeemed_at is null)
);
-- 每張籤同時只能有一筆有效紀錄
create unique index draws_live_ticket_idx on public.draws(ticket_id) where voided_at is null;

create table public.audit_logs (
  id bigint generated always as identity primary key,
  machine_id uuid not null references public.machines(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
```

### 抽獎函式

先鎖定機台資料列，讓同一台的抽獎依序執行，再檢查次數和剩餘籤。以朋友或公司活動的規模，這比複雜的鎖定方式更容易驗證。

```sql
create function public.draw_ticket(p_machine_id uuid, p_request_id uuid)
returns table (draw_id uuid, prize_id uuid, redeem_code text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_machine public.machines%rowtype;
  v_participant public.participants%rowtype;
  v_ticket public.tickets%rowtype;
  v_draw public.draws%rowtype;
  v_used int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_request_id is null then raise exception 'INVALID_REQUEST'; end if;

  select * into v_machine from public.machines m
    where m.id = p_machine_id for update;
  if not found then raise exception 'NOT_JOINED'; end if;

  select * into v_participant from public.participants p
    where p.machine_id = p_machine_id and p.user_id = v_uid;
  if not found then raise exception 'NOT_JOINED'; end if;

  -- 同一個請求重送時，回傳原本的結果
  select * into v_draw from public.draws d
    where d.participant_id = v_participant.id and d.request_id = p_request_id;
  if found then
    return query select v_draw.id, v_draw.prize_id, v_draw.redeem_code;
    return;
  end if;

  if v_participant.blocked_at is not null then raise exception 'BLOCKED'; end if;
  if v_machine.owner_id = v_uid and not v_machine.allow_owner_draw then
    raise exception 'OWNER_CANNOT_DRAW';
  end if;
  if v_machine.status = 'paused' then raise exception 'PAUSED'; end if;
  if v_machine.status <> 'active' then raise exception 'NOT_ACTIVE'; end if;
  if clock_timestamp() < v_machine.starts_at then raise exception 'NOT_STARTED'; end if;
  if clock_timestamp() >= v_machine.ends_at then raise exception 'ENDED'; end if;

  select count(*) into v_used from public.draws d
    where d.participant_id = v_participant.id and d.voided_at is null;
  if v_used >= v_machine.draws_per_person then raise exception 'LIMIT_REACHED'; end if;

  select t.* into v_ticket from public.tickets t
    where t.machine_id = p_machine_id
      and not exists (
        select 1 from public.draws d
        where d.ticket_id = t.id and d.voided_at is null
      )
    order by gen_random_uuid()
    limit 1;
  if not found then raise exception 'SOLD_OUT'; end if;

  -- 兌獎碼在同一機台內重複時重試
  loop
    begin
      insert into public.draws
        (machine_id, participant_id, ticket_id, prize_id, request_id, redeem_code)
      values
        (p_machine_id, v_participant.id, v_ticket.id, v_ticket.prize_id, p_request_id,
         upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)))
      returning * into v_draw;
      exit;
    exception when unique_violation then
      if exists (select 1 from public.draws d
                 where d.ticket_id = v_ticket.id and d.voided_at is null) then
        raise;
      end if;
    end;
  end loop;

  return query select v_draw.id, v_draw.prize_id, v_draw.redeem_code;
end;
$$;

revoke all on function public.draw_ticket(uuid, uuid) from public, anon;
grant execute on function public.draw_ticket(uuid, uuid) to authenticated;
```

前端每次按「轉」產生一個 `request_id`。請求逾時要用**同一個** `request_id` 重試，收到結果後才換新的。

### 其他資料庫函式

| 函式 | 呼叫者 | 作用 |
|---|---|---|
| `publish_machine(id)` | 建立者 | 驗證設定、產生籤、改為 `active`，在同一交易完成 |
| `add_prize_stock(...)` | 建立者 | 追加獎項與籤、寫入稽核紀錄 |
| `set_machine_status(id, status)` | 建立者 | 只允許 4.2 節的狀態轉換 |
| `get_or_rotate_token(id, force)` | 建立者 | 取得目前 token，過期或 `force` 時換新並撤銷舊的 |
| `create_entry_pass(token)` | 所有人 | 驗證 token，建立 15 分鐘入場憑證 |
| `join_machine(pass_id, name)` | 登入者 | 使用憑證並建立參加資格；重複加入時回傳原資格 |
| `get_play_state(id)` | 抽獎者 | 回傳活動、獎項剩餘數、剩餘次數、自己的結果 |
| `set_redeemed(draw_id, bool)` | 建立者 | 兌獎或取消兌獎 |
| `void_draw(draw_id, reason)` | 建立者 | 作廢紀錄 |
| `set_participant_blocked(id, bool)` | 建立者 | 封鎖或解除 |

會改變籤池、狀態、兌獎或作廢的函式，都要先用 `for update` 鎖定同一筆 `machines`，再讀取其他資料，避免和抽獎同時執行時出錯。`email` 由伺服器從登入資料取得，不接受前端傳入。

### 即時更新
建立者後台以 Realtime 訂閱 `draws`，連線中斷時改為每 10 秒重新讀取。抽獎頁在抽獎後、回到前景時重新讀取，不必即時同步。

## 9. 隱私與資料保留

- 抽獎者只能看到自己的結果，不能看到其他人的姓名或信箱。
- 投影頁不顯示中獎名單。
- 活動結束 90 天後，以每日排程刪除整台機台、相關紀錄和圖片。後台要事先標示刪除日期。
- 草稿超過 90 天未更新也刪除。
- 建立者可提前刪除機台，須輸入活動名稱確認。
- 使用者刪除帳號時，先將其參加紀錄的姓名改為「已刪除使用者」並清除信箱，再刪除帳號。自己建立的機台一併刪除，操作前明確告知。
- 使用條款要寫明：禁止用於收費抽獎或賭博；獎品由建立者負責提供。條款初稿標示「待人工審閱」。

## 10. 開發階段與驗收

### 階段 1：專案與登入
建立專案、CLAUDE.md、本機 Supabase、Google 登入和受保護頁面。
- [ ] 登入、登出、登入後返回原頁都正常
- [ ] lint、型別檢查、測試和 build 通過

### 階段 2：資料庫與抽獎核心
完成 migration、RLS、所有資料庫函式與測試。**這一階段先不做畫面。**
- [ ] 100 人同時抽 50 張籤：剛好 50 人成功、50 人得到 `SOLD_OUT`，沒有重複籤
- [ ] 同一人同時送出 20 個請求、上限 3 次：剛好成功 3 次
- [ ] 同一 `request_id` 同時送出 10 次：只有一筆紀錄，回傳同一結果
- [ ] 作廢後籤可再次抽出，次數恢復
- [ ] 抽獎者不能讀取他人紀錄；建立者不能讀取他人機台；沒有人能從前端讀取籤
- [ ] 前端角色無法直接新增或修改抽獎紀錄

### 階段 3：建立與發布
完成 dashboard、編輯、圖片、試抽、發布和複製機台。
- [ ] 各獎項的籤數與設定一致
- [ ] 發布後無法修改被鎖定的欄位，直接呼叫 API 也不行

### 階段 4：QR 與抽獎
開始前先建立雲端 Supabase 和 Vercel 測試環境，供手機實測；正式上線仍在階段 6。
完成 QR 頁、加入、抽獎頁、動畫和結果。
- [ ] 舊 QR 失效；掃碼後在登入途中換 QR，仍可完成加入
- [ ] 重新整理、清 cookie 後重登、換裝置，結果與次數不變
- [ ] 抽獎請求途中斷線，重新整理後能看到結果
- [ ] iPhone 和 Android 的相機、LINE 掃碼都能完成流程

### 階段 5：建立者後台
完成即時紀錄、搜尋、兌獎、作廢、封鎖、追加獎項和 CSV。
- [ ] 抽獎後 10 秒內出現在後台
- [ ] CSV 在 Excel 中文正常，公式內容不會執行

### 階段 6：上線準備
完成隱私頁、條款頁、資料清除排程、刪除帳號、錯誤頁、無障礙檢查和部署。
- [ ] Playwright 跑完「建立 → 發布 → 掃碼連結 → 加入 → 抽獎 → 兌獎」
- [ ] 前端打包檔中沒有 secret key
- [ ] 正式環境完成一次 5 人以上的實測

## 11. 需要我本人處理的事項

請在需要時逐步引導我，不要代填憑證：

1. 安裝 Docker、Node.js、Git。
2. 建立 Supabase 與 Vercel 專案，並查看目前方案限制：免費專案是否會因閒置暫停、免費方案能否用於公司活動。
3. 建立 Google OAuth 用戶端，設定本機與正式環境的返回網址。
4. Google 登入只要求 `openid`、`email`、`profile` 三種基本權限。正式使用前，將 Google OAuth 從測試狀態改為正式發布，避免使用者看到「測試中」警告；若要顯示網站名稱或標誌，另需通過 Google 品牌驗證。
5. 審閱隱私與使用條款。

## 12. 第二版候選

一番賞選籤與最後賞、一次性抽獎碼、LINE 登入、限定公司信箱網域、十連抽、共同管理者、中獎名單投影牆。
