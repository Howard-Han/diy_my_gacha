-- 核心資料表（SPEC 第 8 節）與檢查條件（第 4.1 節）

-- Supabase 預設把 public 的新物件開放給前端角色；先收回，之後逐一授權。
-- 注意：PostgreSQL 內建會把新函式的執行權給 PUBLIC，因此每個新函式仍要自行 revoke。
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- 內部輔助函式與頻率計數；不經由 Data API 開放
create schema private;
revoke all on schema private from public;

create table public.machines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '未命名轉蛋機'
    check (char_length(title) between 1 and 50 and title ~ '\S'),
  description text not null default '' check (char_length(description) <= 500),
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'ended')),
  draws_per_person int not null default 1 check (draws_per_person between 1 and 20),
  allow_owner_draw boolean not null default false,
  qr_ttl_minutes int default 10 check (qr_ttl_minutes in (1, 5, 10, 30, 60)),
  starts_at timestamptz,
  ends_at timestamptz,
  published_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or (starts_at is not null and ends_at is not null)),
  check (ends_at > starts_at and ends_at <= starts_at + interval '30 days'),
  check ((status = 'ended') = (ended_at is not null))
);
comment on column public.machines.qr_ttl_minutes is 'null 代表整場有效';
comment on column public.machines.ended_at is '手動結束的時間；自然截止時為 null，以 ends_at 為準';
create index machines_owner_idx on public.machines(owner_id);

create table public.prizes (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50 and name ~ '\S'),
  -- 格式固定為「擁有者 ID/檔案 ID.副檔名」
  image_path text check (image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  quantity int not null check (quantity between 1 and 500),
  is_consolation boolean not null default false,
  sort_order int not null default 0
);
create index prizes_machine_idx on public.prizes(machine_id);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  prize_id uuid not null references public.prizes(id) on delete cascade
);
create index tickets_machine_idx on public.tickets(machine_id);
create index tickets_prize_idx on public.tickets(prize_id);

create table public.entry_tokens (
  token text primary key,
  machine_id uuid not null references public.machines(id) on delete cascade,
  whole_event boolean not null default false,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
-- 每台機台同時只有一個未撤銷的 token
create unique index entry_tokens_current_idx
  on public.entry_tokens(machine_id) where revoked_at is null;

create table public.entry_passes (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index entry_passes_machine_idx on public.entry_passes(machine_id);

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
create index participants_user_idx on public.participants(user_id);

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
  void_reason text check (char_length(void_reason) between 1 and 200),
  unique (participant_id, request_id),
  unique (machine_id, redeem_code),
  check (voided_at is null or redeemed_at is null),
  check ((voided_at is null) = (void_reason is null))
);
-- 每張籤同時只能有一筆有效紀錄
create unique index draws_live_ticket_idx on public.draws(ticket_id) where voided_at is null;
create index draws_ticket_idx on public.draws(ticket_id);
create index draws_prize_idx on public.draws(prize_id);
create index draws_machine_time_idx on public.draws(machine_id, drawn_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  machine_id uuid not null references public.machines(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_machine_idx on public.audit_logs(machine_id, created_at);
create index audit_logs_actor_idx on public.audit_logs(actor_id);

create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

-- 建立者後台以 Realtime 訂閱抽獎紀錄；仍受 RLS 限制
alter publication supabase_realtime add table public.draws;
