-- 階段 3：獎項圖片儲存空間，以及一次儲存整份草稿

-- 圖片網址含隨機 ID，讀取公開；上傳與刪除只限自己的資料夾。
-- 伺服器會先解碼並重新輸出為 WebP，這裡再限制類型與大小。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prize-images', 'prize-images', true, 2097152, array['image/webp']);

create policy "owner reads own prize images" on storage.objects
  for select to authenticated
  using (bucket_id = 'prize-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner uploads own prize images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'prize-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
-- 仍有獎項引用的圖片不能刪除，包括已發布的機台。
-- 必須寫 objects.name：prizes 也有 name 欄位，省略時會誤用獎項名稱
create policy "owner deletes unused prize images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prize-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.prizes p where p.image_path = objects.name));

-- 在同一交易儲存設定與所有獎項；回傳不再使用的圖片路徑。
-- 刻意使用 security invoker：沿用草稿的 RLS、欄位權限與觸發器，不增加任何權力。
create function public.save_draft(p_machine_id uuid, p_settings jsonb, p_prizes jsonb)
returns text[] language plpgsql security invoker set search_path = '' as $$
declare
  v_old_paths text[];
begin
  if jsonb_typeof(p_prizes) is distinct from 'array' then raise exception 'INVALID_REQUEST'; end if;
  if jsonb_array_length(p_prizes) > 30 then raise exception 'PRIZE_LIMIT_REACHED'; end if;

  update public.machines m set
      title = p_settings ->> 'title',
      description = coalesce(p_settings ->> 'description', ''),
      draws_per_person = (p_settings ->> 'draws_per_person')::int,
      allow_owner_draw = (p_settings ->> 'allow_owner_draw')::boolean,
      qr_ttl_minutes = (p_settings ->> 'qr_ttl_minutes')::int,
      starts_at = (p_settings ->> 'starts_at')::timestamptz,
      ends_at = (p_settings ->> 'ends_at')::timestamptz
    where m.id = p_machine_id and m.status = 'draft';
  if not found then raise exception 'MACHINE_LOCKED'; end if;

  select array_agg(p.image_path) into v_old_paths
    from public.prizes p where p.machine_id = p_machine_id;
  delete from public.prizes p where p.machine_id = p_machine_id;
  insert into public.prizes (machine_id, name, image_path, quantity, is_consolation, sort_order)
    select p_machine_id, x.value ->> 'name', x.value ->> 'image_path',
           (x.value ->> 'quantity')::int, (x.value ->> 'is_consolation')::boolean, x.position
    from jsonb_array_elements(p_prizes) with ordinality as x(value, position);

  return (
    select coalesce(array_agg(distinct o.path), '{}') from unnest(v_old_paths) as o(path)
    where o.path is not null
      and not exists (select 1 from public.prizes p where p.image_path = o.path));
end;
$$;
revoke execute on function public.save_draft(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_draft(uuid, jsonb, jsonb) to authenticated;
