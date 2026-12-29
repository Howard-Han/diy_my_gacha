-- 階段 4：QR 頁與加入頁需要的資料

-- 多回傳伺服器時間與機台狀態：投影頁的倒數不能依賴裝置時鐘。
-- 回傳欄位改變，必須先刪除再建立。
drop function public.get_or_rotate_token(uuid, boolean);

create function public.get_or_rotate_token(p_machine_id uuid, p_force boolean default false)
returns table (token text, expires_at timestamptz, whole_event boolean, status text, server_time timestamptz)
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
  return query select v_token.token, v_token.expires_at, v_token.whole_event,
                      v_machine.status, clock_timestamp();
end;
$$;

-- IP 上限只計失敗的請求。請求由網站伺服器轉送，大家看起來是同一個 IP；
-- 若連有效的 QR 也計入，有人大量送出無效 token 就能擋住整場活動。
create or replace function public.create_entry_pass(p_token text)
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
  select * into v_token from public.entry_tokens t
    where t.token = p_token and t.revoked_at is null;
  select * into v_machine from public.machines m where m.id = v_token.machine_id;
  -- 先判斷活動結束：「整場有效」的 token 會和活動同時到期，此時應說明已結束
  v_error := case
    when v_machine.id is null then 'QR_INVALID'
    when v_machine.status = 'ended' or clock_timestamp() >= v_machine.ends_at then 'ENDED'
    when v_token.expires_at <= clock_timestamp() then 'QR_INVALID'
    when v_machine.status = 'paused' then 'PAUSED'
  end;
  if v_error is not null then
    if not private.hit_rate_limit('pass-ip:' || md5(v_ip), 3000, interval '1 minute') then
      v_error := 'RATE_LIMITED';
    end if;
  elsif not private.hit_rate_limit('pass-machine:' || v_machine.id, 1200, interval '1 minute') then
    v_error := 'RATE_LIMITED';
  end if;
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

-- 加入頁：讓抽獎者在提供姓名與信箱前，先知道是哪個活動。
-- 只有持有憑證 ID（隨機值，存在 httpOnly cookie）的人查得到。判斷順序與 join_machine 相同。
create function public.get_entry_pass(p_pass_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_pass public.entry_passes%rowtype;
  v_machine public.machines%rowtype;
  v_error text;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_pass from public.entry_passes e where e.id = p_pass_id;
  select * into v_machine from public.machines m where m.id = v_pass.machine_id;
  if v_machine.id is null then return jsonb_build_object('error_code', 'PASS_INVALID'); end if;
  if exists (select 1 from public.participants p
             where p.machine_id = v_machine.id and p.user_id = auth.uid()) then
    return jsonb_build_object('joined_machine_id', v_machine.id);
  end if;

  v_error := case
    when v_pass.used_at is not null then 'PASS_USED'
    when v_pass.expires_at <= now() then 'PASS_EXPIRED'
    when v_machine.status = 'paused' then 'PAUSED'
    when v_machine.status <> 'active' or now() >= v_machine.ends_at then 'ENDED'
    when v_machine.owner_id = auth.uid() and not v_machine.allow_owner_draw then 'OWNER_CANNOT_DRAW'
  end;
  if v_error is not null then return jsonb_build_object('error_code', v_error); end if;
  return jsonb_build_object('title', v_machine.title, 'description', v_machine.description);
end;
$$;

revoke execute on function
  public.get_or_rotate_token(uuid, boolean), public.get_entry_pass(uuid)
from public, anon, authenticated;
grant execute on function
  public.get_or_rotate_token(uuid, boolean), public.get_entry_pass(uuid)
to authenticated;
