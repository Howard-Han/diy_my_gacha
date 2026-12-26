-- 交易邏輯（SPEC 第 8 節）
--
-- 鎖定順序一律為：頻率計數 → machines → 其他資料表。
-- 抽獎、加入、換取憑證以 error_code 欄位回傳業務錯誤而不拋出例外，
-- 否則交易復原時頻率計數也會一起消失。其餘函式直接拋出例外。

-- ── 內部輔助 ─────────────────────────────────────────────

create function private.hit_rate_limit(p_key text, p_max int, p_window interval)
returns boolean language sql volatile set search_path = '' as $$
  insert into private.rate_limits as r (key, window_start, hits)
  values (p_key, clock_timestamp(), 1)
  on conflict (key) do update set
    hits = case when r.window_start <= clock_timestamp() - p_window then 1 else r.hits + 1 end,
    window_start = case when r.window_start <= clock_timestamp() - p_window
                        then clock_timestamp() else r.window_start end
  returning hits <= p_max;
$$;

-- 鎖定機台並確認呼叫者是建立者；不是自己的機台與不存在的機台回應相同
create function private.lock_owned_machine(p_machine_id uuid)
returns public.machines language plpgsql set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_machine from public.machines m
    where m.id = p_machine_id and m.owner_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_machine;
end;
$$;

create function private.log_action(p_machine_id uuid, p_action text, p_detail jsonb default '{}')
returns void language sql volatile set search_path = '' as $$
  insert into public.audit_logs (machine_id, actor_id, action, detail)
  values (p_machine_id, auth.uid(), p_action, p_detail);
$$;

create function private.delete_at(p_machine public.machines)
returns timestamptz language sql immutable set search_path = '' as $$
  select coalesce(p_machine.ended_at, p_machine.ends_at) + interval '90 days';
$$;

-- 複製的機台會共用圖片，只回傳已沒有任何獎項引用的檔案
create function private.unreferenced_images(p_paths text[])
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct x.path), '{}')
  from unnest(p_paths) as x(path)
  where x.path is not null
    and not exists (select 1 from public.prizes p where p.image_path = x.path);
$$;

-- ── 抽獎 ─────────────────────────────────────────────────

create function private.draw_ticket_core(p_machine_id uuid, p_request_id uuid)
returns table (draw_id uuid, prize_id uuid, redeem_code text)
language plpgsql set search_path = '' as $$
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
  if v_machine.status = 'ended' then raise exception 'ENDED'; end if;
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

create function public.draw_ticket(p_machine_id uuid, p_request_id uuid)
returns table (draw_id uuid, prize_id uuid, redeem_code text, error_code text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not private.hit_rate_limit('draw:' || auth.uid(), 60, interval '1 minute') then
    return query select null::uuid, null::uuid, null::text, 'RATE_LIMITED';
    return;
  end if;
  begin
    return query select c.draw_id, c.prize_id, c.redeem_code, null::text
      from private.draw_ticket_core(p_machine_id, p_request_id) c;
  exception when raise_exception then
    return query select null::uuid, null::uuid, null::text, sqlerrm;
  end;
end;
$$;

-- ── QR 與加入 ────────────────────────────────────────────

create function public.get_or_rotate_token(p_machine_id uuid, p_force boolean default false)
returns table (token text, expires_at timestamptz, whole_event boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_machine public.machines%rowtype;
  v_token public.entry_tokens%rowtype;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if v_machine.status = 'draft' then raise exception 'NOT_ACTIVE'; end if;
  if v_machine.status = 'ended' or clock_timestamp() >= v_machine.ends_at then
    raise exception 'ENDED';
  end if;

  select * into v_token from public.entry_tokens t
    where t.machine_id = p_machine_id and t.revoked_at is null;
  if not found or coalesce(p_force, false) or v_token.expires_at <= clock_timestamp() then
    update public.entry_tokens t set revoked_at = clock_timestamp()
      where t.machine_id = p_machine_id and t.revoked_at is null;
    insert into public.entry_tokens (token, machine_id, whole_event, expires_at)
    values (
      -- 192 bits 隨機值，與機台 ID 無關
      translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'),
      p_machine_id,
      v_machine.qr_ttl_minutes is null,
      case when v_machine.qr_ttl_minutes is null then v_machine.ends_at
           else clock_timestamp() + make_interval(mins => v_machine.qr_ttl_minutes) end
    ) returning * into v_token;
  end if;
  return query select v_token.token, v_token.expires_at, v_token.whole_event;
end;
$$;

create function public.create_entry_pass(p_token text)
returns table (pass_id uuid, expires_at timestamptz, error_code text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  v_ip text := coalesce(v_headers ->> 'cf-connecting-ip',
                        split_part(v_headers ->> 'x-forwarded-for', ',', 1), 'unknown');
  v_token public.entry_tokens%rowtype;
  v_machine public.machines%rowtype;
  v_pass public.entry_passes%rowtype;
  v_error text;
begin
  -- 同一場活動常共用 IP，且請求可能來自網站伺服器，因此 IP 上限很寬鬆
  if not private.hit_rate_limit('pass-ip:' || md5(v_ip), 3000, interval '1 minute') then
    return query select null::uuid, null::timestamptz, 'RATE_LIMITED';
    return;
  end if;

  select * into v_token from public.entry_tokens t
    where t.token = p_token and t.revoked_at is null;
  select * into v_machine from public.machines m where m.id = v_token.machine_id;
  -- 先判斷活動結束：「整場有效」的 token 會和活動同時到期，此時應說明已結束
  v_error := case
    when v_machine.id is null then 'QR_INVALID'
    when v_machine.status = 'ended' or clock_timestamp() >= v_machine.ends_at then 'ENDED'
    when v_token.expires_at <= clock_timestamp() then 'QR_INVALID'
    when v_machine.status = 'paused' then 'PAUSED'
    when not private.hit_rate_limit('pass-machine:' || v_machine.id, 1200, interval '1 minute')
      then 'RATE_LIMITED'
  end;
  if v_error is not null then
    return query select null::uuid, null::timestamptz, v_error;
    return;
  end if;

  insert into public.entry_passes (machine_id, expires_at)
    values (v_machine.id, clock_timestamp() + interval '15 minutes')
    returning * into v_pass;
  return query select v_pass.id, v_pass.expires_at, null::text;
end;
$$;

create function private.join_machine_core(p_pass_id uuid, p_name text)
returns table (participant_id uuid, machine_id uuid)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(p_name);
  v_pass public.entry_passes%rowtype;
  v_machine public.machines%rowtype;
  v_participant_id uuid;
begin
  select * into v_pass from public.entry_passes e where e.id = p_pass_id;
  if not found then raise exception 'PASS_INVALID'; end if;

  select * into v_machine from public.machines m where m.id = v_pass.machine_id for update;
  if not found then raise exception 'PASS_INVALID'; end if;

  -- 重複加入時回傳原資格，即使憑證已使用或過期
  select p.id into v_participant_id from public.participants p
    where p.machine_id = v_machine.id and p.user_id = v_uid;
  if found then
    return query select v_participant_id, v_machine.id;
    return;
  end if;

  -- 取得機台鎖後重新讀取，憑證才不會被兩人同時使用
  select * into v_pass from public.entry_passes e where e.id = p_pass_id for update;
  if v_pass.used_at is not null then raise exception 'PASS_USED'; end if;
  if v_pass.expires_at <= clock_timestamp() then raise exception 'PASS_EXPIRED'; end if;
  if v_machine.status = 'paused' then raise exception 'PAUSED'; end if;
  if v_machine.status <> 'active' or clock_timestamp() >= v_machine.ends_at then
    raise exception 'ENDED';
  end if;
  if v_machine.owner_id = v_uid and not v_machine.allow_owner_draw then
    raise exception 'OWNER_CANNOT_DRAW';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 30 or v_name ~ '[[:cntrl:]]' then
    raise exception 'INVALID_NAME';
  end if;

  update public.entry_passes e set used_at = clock_timestamp() where e.id = p_pass_id;
  insert into public.participants (machine_id, user_id, display_name, email)
    select v_machine.id, u.id, v_name, u.email from auth.users u where u.id = v_uid
    returning id into v_participant_id;
  if v_participant_id is null then raise exception 'NOT_AUTHENTICATED'; end if;
  return query select v_participant_id, v_machine.id;
end;
$$;

create function public.join_machine(p_pass_id uuid, p_name text)
returns table (participant_id uuid, machine_id uuid, error_code text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not private.hit_rate_limit('join:' || auth.uid(), 20, interval '1 minute') then
    return query select null::uuid, null::uuid, 'RATE_LIMITED';
    return;
  end if;
  begin
    return query select c.participant_id, c.machine_id, null::text
      from private.join_machine_core(p_pass_id, p_name) c;
  exception when raise_exception then
    return query select null::uuid, null::uuid, sqlerrm;
  end;
end;
$$;

-- ── 抽獎者讀取 ───────────────────────────────────────────

-- 只含自己的結果；銘謝惠顧不顯示兌獎碼，作廢不顯示原因
create function private.participant_draws(p_participant_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id,
      'prize_id', p.id,
      'prize_name', p.name,
      'image_path', p.image_path,
      'is_consolation', p.is_consolation,
      'redeem_code', case when p.is_consolation then null else d.redeem_code end,
      'drawn_at', d.drawn_at,
      'redeemed_at', d.redeemed_at,
      'voided_at', d.voided_at
    ) order by d.drawn_at desc), '[]')
  from public.draws d join public.prizes p on p.id = d.prize_id
  where d.participant_id = p_participant_id;
$$;

-- stable：整個函式使用同一個快照，各數字彼此一致
create function public.get_play_state(p_machine_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
  v_participant public.participants%rowtype;
  v_prizes jsonb;
  v_remaining int;
  v_used int;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_participant from public.participants p
    where p.machine_id = p_machine_id and p.user_id = auth.uid();
  if not found then raise exception 'NOT_JOINED'; end if;
  select * into v_machine from public.machines m where m.id = p_machine_id;

  select coalesce(sum(x.remaining), 0)::int,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'name', x.name, 'image_path', x.image_path,
           'is_consolation', x.is_consolation, 'total', x.quantity, 'remaining', x.remaining
         ) order by x.sort_order, x.id), '[]')
    into v_remaining, v_prizes
    from (
      select p.*, (
        select count(*) from public.tickets t
        where t.prize_id = p.id and not exists (
          select 1 from public.draws d where d.ticket_id = t.id and d.voided_at is null)
      )::int as remaining
      from public.prizes p where p.machine_id = p_machine_id
    ) x;

  select count(*) into v_used from public.draws d
    where d.participant_id = v_participant.id and d.voided_at is null;

  return jsonb_build_object(
    'machine', jsonb_build_object(
      'id', v_machine.id, 'title', v_machine.title, 'description', v_machine.description,
      'starts_at', v_machine.starts_at, 'ends_at', v_machine.ends_at,
      'draws_per_person', v_machine.draws_per_person,
      'delete_at', private.delete_at(v_machine)),
    -- 代碼與 draw_ticket 的 error_code 相同，順序也一致
    'availability', case
      when v_participant.blocked_at is not null then 'BLOCKED'
      when v_machine.status = 'paused' then 'PAUSED'
      when v_machine.status = 'ended' then 'ENDED'
      when now() < v_machine.starts_at then 'NOT_STARTED'
      when now() >= v_machine.ends_at then 'ENDED'
      when v_used >= v_machine.draws_per_person then 'LIMIT_REACHED'
      when v_remaining = 0 then 'SOLD_OUT'
      else 'OPEN' end,
    'server_time', now(),
    'display_name', v_participant.display_name,
    'draws_left', greatest(v_machine.draws_per_person - v_used, 0),
    'total_remaining', v_remaining,
    'prizes', v_prizes,
    'stock_added_at', (
      select coalesce(jsonb_agg(a.created_at order by a.created_at), '[]')
      from public.audit_logs a
      where a.machine_id = p_machine_id and a.action = 'stock_added'),
    'draws', private.participant_draws(v_participant.id)
  );
end;
$$;

create function public.get_my_draws()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'machine_id', m.id, 'title', m.title, 'joined_at', p.joined_at,
        'ends_at', coalesce(m.ended_at, m.ends_at),
        'delete_at', private.delete_at(m),
        'draws', private.participant_draws(p.id)
      ) order by p.joined_at desc), '[]')
    from public.participants p join public.machines m on m.id = p.machine_id
    where p.user_id = auth.uid());
end;
$$;

-- ── 建立者：機台 ─────────────────────────────────────────

create function public.publish_machine(p_machine_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
  v_starts_at timestamptz;
  v_kinds int;
  v_total int;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if v_machine.status <> 'draft' then raise exception 'ALREADY_PUBLISHED'; end if;

  select count(*), coalesce(sum(p.quantity), 0) into v_kinds, v_total
    from public.prizes p where p.machine_id = p_machine_id;
  if v_kinds not between 1 and 30 then raise exception 'INVALID_PRIZE_COUNT'; end if;
  if v_total > 1000 then raise exception 'TOO_MANY_TICKETS'; end if;

  -- 未填或已過去的開始時間，以發布當下為準
  v_starts_at := greatest(v_machine.starts_at, now());
  if v_machine.ends_at is null or v_machine.ends_at <= v_starts_at
     or v_machine.ends_at > v_starts_at + interval '30 days' then
    raise exception 'INVALID_SCHEDULE';
  end if;

  insert into public.tickets (machine_id, prize_id)
    select p.machine_id, p.id
    from public.prizes p cross join lateral generate_series(1, p.quantity)
    where p.machine_id = p_machine_id;
  update public.machines m
    set status = 'active', starts_at = v_starts_at, published_at = now()
    where m.id = p_machine_id;
  perform private.log_action(p_machine_id, 'published', jsonb_build_object('tickets', v_total));
end;
$$;

-- 增加既有獎項：傳 p_prize_id 與 p_quantity；追加新獎項：p_prize_id 為 null 並傳其餘欄位
create function public.add_prize_stock(
  p_machine_id uuid,
  p_quantity int,
  p_prize_id uuid default null,
  p_name text default null,
  p_image_path text default null,
  p_is_consolation boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
  v_prize_id uuid := p_prize_id;
  v_kinds int;
  v_total int;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if v_machine.status not in ('active', 'paused') then raise exception 'NOT_ACTIVE'; end if;
  if p_quantity is null or p_quantity not between 1 and 500 then
    raise exception 'INVALID_QUANTITY';
  end if;
  select count(*), sum(p.quantity) into v_kinds, v_total
    from public.prizes p where p.machine_id = p_machine_id;
  if v_total + p_quantity > 1000 then raise exception 'TOO_MANY_TICKETS'; end if;

  if v_prize_id is null then
    if v_kinds >= 30 then raise exception 'INVALID_PRIZE_COUNT'; end if;
    if p_image_path is not null and split_part(p_image_path, '/', 1) <> auth.uid()::text then
      raise exception 'INVALID_IMAGE';
    end if;
    insert into public.prizes (machine_id, name, image_path, quantity, is_consolation, sort_order)
      select p_machine_id, p_name, p_image_path, p_quantity, coalesce(p_is_consolation, false),
             max(p.sort_order) + 1
      from public.prizes p where p.machine_id = p_machine_id
      returning id into v_prize_id;
  else
    if p_name is not null or p_image_path is not null then raise exception 'PRIZE_LOCKED'; end if;
    if (select p.quantity + p_quantity from public.prizes p
        where p.id = v_prize_id and p.machine_id = p_machine_id) > 500 then
      raise exception 'INVALID_QUANTITY';
    end if;
    update public.prizes p set quantity = p.quantity + p_quantity
      where p.id = v_prize_id and p.machine_id = p_machine_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;

  insert into public.tickets (machine_id, prize_id)
    select p_machine_id, v_prize_id from generate_series(1, p_quantity);
  perform private.log_action(p_machine_id, 'stock_added',
    jsonb_build_object('prize_id', v_prize_id, 'quantity', p_quantity, 'new_prize', p_prize_id is null));
  return v_prize_id;
end;
$$;

create function public.set_machine_status(p_machine_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if not coalesce((v_machine.status, p_status) in
      (('active', 'paused'), ('paused', 'active'), ('active', 'ended'), ('paused', 'ended')), false) then
    raise exception 'INVALID_TRANSITION';
  end if;
  update public.machines m set
      status = p_status,
      -- 已過截止時間才手動結束時，刪除日仍從截止時間起算
      ended_at = case when p_status = 'ended' then least(now(), m.ends_at) end
    where m.id = p_machine_id;
  perform private.log_action(p_machine_id, 'status_changed',
    jsonb_build_object('from', v_machine.status, 'to', p_status));
end;
$$;

-- 發布後唯一能修改的設定（SPEC 4.3）；三個值都要傳
create function public.update_live_settings(
  p_machine_id uuid, p_description text, p_qr_ttl_minutes int, p_ends_at timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if v_machine.status not in ('active', 'paused') then raise exception 'NOT_ACTIVE'; end if;
  if p_ends_at is null or p_ends_at < v_machine.ends_at
     or p_ends_at > v_machine.starts_at + interval '30 days'
     or (p_ends_at > v_machine.ends_at and p_ends_at <= clock_timestamp()) then
    raise exception 'INVALID_SCHEDULE';
  end if;

  update public.machines m set
      description = coalesce(p_description, ''), qr_ttl_minutes = p_qr_ttl_minutes, ends_at = p_ends_at
    where m.id = p_machine_id;
  if v_machine.qr_ttl_minutes is distinct from p_qr_ttl_minutes then
    -- 有效時間改變後，下次開啟 QR 頁就依新設定產生
    update public.entry_tokens t set revoked_at = clock_timestamp()
      where t.machine_id = p_machine_id and t.revoked_at is null;
  else
    update public.entry_tokens t set expires_at = p_ends_at
      where t.machine_id = p_machine_id and t.revoked_at is null and t.whole_event;
  end if;
  perform private.log_action(p_machine_id, 'settings_changed', jsonb_build_object(
    'qr_ttl_minutes', p_qr_ttl_minutes, 'ends_at', p_ends_at));
end;
$$;

create function public.copy_machine(p_machine_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
  v_new_id uuid;
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  -- 不複製時間；圖片與原機台共用檔案
  insert into public.machines (owner_id, title, description, draws_per_person, allow_owner_draw, qr_ttl_minutes)
    values (v_machine.owner_id, v_machine.title, v_machine.description,
            v_machine.draws_per_person, v_machine.allow_owner_draw, v_machine.qr_ttl_minutes)
    returning id into v_new_id;
  insert into public.prizes (machine_id, name, image_path, quantity, is_consolation, sort_order)
    select v_new_id, p.name, p.image_path, p.quantity, p.is_consolation, p.sort_order
    from public.prizes p where p.machine_id = p_machine_id;
  return v_new_id;
end;
$$;

-- 回傳已無人引用的圖片路徑，由伺服器經 Storage API 刪除
create function public.delete_machine(p_machine_id uuid, p_confirm_title text)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
  v_paths text[];
begin
  v_machine := private.lock_owned_machine(p_machine_id);
  if p_confirm_title is distinct from v_machine.title then raise exception 'TITLE_MISMATCH'; end if;
  select array_agg(p.image_path) into v_paths from public.prizes p where p.machine_id = p_machine_id;
  delete from public.machines m where m.id = p_machine_id;
  return private.unreferenced_images(v_paths);
end;
$$;

-- ── 建立者：兌獎、作廢、封鎖 ─────────────────────────────

-- 先由紀錄找到機台並鎖定，再重新讀取紀錄
create function private.lock_owned_draw(p_draw_id uuid)
returns public.draws language plpgsql set search_path = '' as $$
declare
  v_draw public.draws%rowtype;
begin
  perform private.lock_owned_machine(
    (select d.machine_id from public.draws d where d.id = p_draw_id));
  select * into v_draw from public.draws d where d.id = p_draw_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_draw;
end;
$$;

create function public.set_redeemed(p_draw_id uuid, p_redeemed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_draw public.draws%rowtype;
begin
  v_draw := private.lock_owned_draw(p_draw_id);
  if p_redeemed is null then raise exception 'INVALID_REQUEST'; end if;
  if v_draw.voided_at is not null then raise exception 'VOIDED'; end if;
  if (select p.is_consolation from public.prizes p where p.id = v_draw.prize_id) then
    raise exception 'NOT_REDEEMABLE';
  end if;
  if (v_draw.redeemed_at is not null) = p_redeemed then return; end if;
  update public.draws d set redeemed_at = case when p_redeemed then clock_timestamp() end
    where d.id = p_draw_id;
  perform private.log_action(v_draw.machine_id,
    case when p_redeemed then 'redeemed' else 'redeem_cancelled' end,
    jsonb_build_object('draw_id', p_draw_id));
end;
$$;

create function public.void_draw(p_draw_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_draw public.draws%rowtype;
  v_reason text := btrim(p_reason);
begin
  v_draw := private.lock_owned_draw(p_draw_id);
  if v_draw.voided_at is not null then raise exception 'VOIDED'; end if;
  if v_draw.redeemed_at is not null then raise exception 'ALREADY_REDEEMED'; end if;
  if v_reason is null or char_length(v_reason) not between 1 and 200 then
    raise exception 'INVALID_REASON';
  end if;
  update public.draws d set voided_at = clock_timestamp(), void_reason = v_reason
    where d.id = p_draw_id;
  perform private.log_action(v_draw.machine_id, 'draw_voided', jsonb_build_object('draw_id', p_draw_id));
end;
$$;

create function public.set_participant_blocked(p_participant_id uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_machine public.machines%rowtype;
begin
  v_machine := private.lock_owned_machine(
    (select p.machine_id from public.participants p where p.id = p_participant_id));
  if p_blocked is null then raise exception 'INVALID_REQUEST'; end if;
  update public.participants p
    set blocked_at = case when p_blocked then coalesce(p.blocked_at, clock_timestamp()) end
    where p.id = p_participant_id;
  perform private.log_action(v_machine.id,
    case when p_blocked then 'participant_blocked' else 'participant_unblocked' end,
    jsonb_build_object('participant_id', p_participant_id));
end;
$$;

-- ── 僅限伺服器端 secret key ──────────────────────────────

-- 刪除帳號前呼叫。不開放給使用者本人，否則可藉此隱藏身分又繼續抽獎。
create function public.anonymize_user(p_user_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.participants set display_name = '已刪除使用者', email = null
  where user_id = p_user_id;
$$;

-- 每日清除；回傳已無人引用的圖片路徑，由排程經 Storage API 刪除
create function public.purge_expired()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_paths text[];
begin
  select array_agg(x.id) into v_ids from (
    select m.id from public.machines m
    where (m.status = 'draft' and m.updated_at < now() - interval '90 days')
       or (m.status <> 'draft' and private.delete_at(m) < now())
    for update
  ) x;
  select array_agg(p.image_path) into v_paths from public.prizes p where p.machine_id = any(v_ids);
  delete from public.machines m where m.id = any(v_ids);
  delete from public.entry_passes e where e.expires_at < now() - interval '1 day';
  delete from private.rate_limits r where r.window_start < now() - interval '1 day';
  return private.unreferenced_images(v_paths);
end;
$$;

-- ── 執行權：先全部收回，再逐一授權 ───────────────────────

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public;

grant execute on function
  public.draw_ticket(uuid, uuid),
  public.get_or_rotate_token(uuid, boolean),
  public.create_entry_pass(text),
  public.join_machine(uuid, text),
  public.get_play_state(uuid),
  public.get_my_draws(),
  public.publish_machine(uuid),
  public.add_prize_stock(uuid, int, uuid, text, text, boolean),
  public.set_machine_status(uuid, text),
  public.update_live_settings(uuid, text, int, timestamptz),
  public.copy_machine(uuid),
  public.delete_machine(uuid, text),
  public.set_redeemed(uuid, boolean),
  public.void_draw(uuid, text),
  public.set_participant_blocked(uuid, boolean)
to authenticated;

-- 掃碼時尚未登入
grant execute on function public.create_entry_pass(text) to anon;

grant execute on function public.anonymize_user(uuid), public.purge_expired() to service_role;
