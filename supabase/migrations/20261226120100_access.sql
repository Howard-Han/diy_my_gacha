-- RLS、欄位權限與草稿編輯的保護（SPEC 第 6 節）

alter table public.machines enable row level security;
alter table public.prizes enable row level security;
alter table public.tickets enable row level security;
alter table public.entry_tokens enable row level security;
alter table public.entry_passes enable row level security;
alter table public.participants enable row level security;
alter table public.draws enable row level security;
alter table public.audit_logs enable row level security;
alter table private.rate_limits enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- tickets、entry_tokens、entry_passes 沒有任何授權或 policy：前端完全無法存取。

-- 機台：建立者可讀；只有草稿可直接修改，而且碰不到 status 等欄位。
grant select on public.machines to authenticated;
grant insert (title, description, draws_per_person, allow_owner_draw, qr_ttl_minutes, starts_at, ends_at),
      update (title, description, draws_per_person, allow_owner_draw, qr_ttl_minutes, starts_at, ends_at)
  on public.machines to authenticated;

create policy "owner reads machines" on public.machines
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates drafts" on public.machines
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'draft');
create policy "owner edits drafts" on public.machines
  for update to authenticated
  using (owner_id = (select auth.uid()) and status = 'draft')
  with check (owner_id = (select auth.uid()) and status = 'draft');

-- 獎項：同樣只有草稿可直接修改。
grant select, delete on public.prizes to authenticated;
grant insert (machine_id, name, image_path, quantity, is_consolation, sort_order),
      update (name, image_path, quantity, is_consolation, sort_order)
  on public.prizes to authenticated;

create policy "owner reads prizes" on public.prizes
  for select to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid())));
create policy "owner adds draft prizes" on public.prizes
  for insert to authenticated
  with check (
    exists (select 1 from public.machines m
            where m.id = machine_id and m.owner_id = (select auth.uid()) and m.status = 'draft')
    -- 只能引用自己資料夾內的圖片，避免日後清除時刪到別人的檔案
    and (image_path is null or split_part(image_path, '/', 1) = (select auth.uid())::text)
  );
create policy "owner edits draft prizes" on public.prizes
  for update to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid()) and m.status = 'draft'))
  with check (image_path is null or split_part(image_path, '/', 1) = (select auth.uid())::text);
create policy "owner deletes draft prizes" on public.prizes
  for delete to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid()) and m.status = 'draft'));

-- 參加者、抽獎紀錄、稽核紀錄：只有建立者能直接讀取。
-- 抽獎者改用 get_play_state()、get_my_draws()，因此看不到作廢原因。
grant select on public.participants, public.draws, public.audit_logs to authenticated;
create policy "owner reads participants" on public.participants
  for select to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid())));
create policy "owner reads draws" on public.draws
  for select to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid())));
create policy "owner reads audit logs" on public.audit_logs
  for select to authenticated
  using (exists (select 1 from public.machines m
                 where m.id = machine_id and m.owner_id = (select auth.uid())));

create function private.touch_machine() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger machines_touch before update on public.machines
  for each row execute function private.touch_machine();

create function private.enforce_machine_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- 同一人同時建立多台時依序檢查
  perform pg_advisory_xact_lock(hashtextextended('machine_limit:' || new.owner_id, 0));
  if (select count(*) from public.machines m where m.owner_id = new.owner_id) >= 20 then
    raise exception 'MACHINE_LIMIT_REACHED';
  end if;
  return new;
end;
$$;
create trigger machines_limit before insert on public.machines
  for each row execute function private.enforce_machine_limit();

-- 前端直接改獎項時，先鎖定機台再確認仍是草稿，避免和發布同時執行而使籤數不符。
-- 刻意使用 security invoker：下方 update 會套用「只能改自己的草稿」policy，
-- 並順便更新 updated_at。資料庫函式以 postgres 執行，會自行鎖定，故略過。
create function private.guard_draft_prizes() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_machine_id uuid := case when tg_op = 'DELETE' then old.machine_id else new.machine_id end;
begin
  if current_user in ('anon', 'authenticated') then
    update public.machines m set title = m.title where m.id = v_machine_id;
    if not found then raise exception 'MACHINE_LOCKED'; end if;
    if tg_op = 'INSERT'
       and (select count(*) from public.prizes p where p.machine_id = v_machine_id) >= 30 then
      raise exception 'PRIZE_LIMIT_REACHED';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger prizes_guard_draft before insert or update or delete on public.prizes
  for each row execute function private.guard_draft_prizes();
