-- Safety: players can block and report other players.
-- Blocking ends any friendship, stops friend requests both ways, and hides
-- you from their player search. Reports are kept for review and also block.

create table if not exists app_private.blocks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);
create index if not exists blocks_blocked_idx on app_private.blocks (blocked_id);

create table if not exists app_private.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reported uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  context text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create index if not exists reports_reported_idx on app_private.reports (reported, created_at desc);
create index if not exists reports_reporter_idx on app_private.reports (reporter, created_at desc);

create or replace function app_private.is_blocked_pair(a uuid, b uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from app_private.blocks
                 where (user_id = a and blocked_id = b) or (user_id = b and blocked_id = a));
$$;

create or replace function public.block_player(p_id uuid, p_secret text, p_other uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  if p_other is null or p_other = p_id then return; end if;
  if not exists (select 1 from public.profiles where id = p_other) then return; end if;
  if (select count(*) from app_private.blocks where user_id = p_id) >= 1000 then
    raise exception 'too many blocked players';
  end if;
  insert into app_private.blocks (user_id, blocked_id) values (p_id, p_other) on conflict do nothing;
  delete from public.friend_requests
   where (from_id = p_id and to_id = p_other) or (from_id = p_other and to_id = p_id);
end $$;

create or replace function public.unblock_player(p_id uuid, p_secret text, p_other uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  delete from app_private.blocks where user_id = p_id and blocked_id = p_other;
end $$;

create or replace function public.my_blocks(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'avatar', p.avatar,
                                        'friend_code', p.friend_code, 'created_at', p.created_at) order by b.created_at desc)
    from app_private.blocks b join public.profiles p on p.id = b.blocked_id
    where b.user_id = p_id), '[]'::jsonb);
end $$;

-- Returns 'reported', 'already' (same player reported today) or 'limit' (too many reports today).
create or replace function public.report_player(p_id uuid, p_secret text, p_other uuid, p_reason text, p_details text, p_context text)
returns text language plpgsql security definer set search_path to '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  if p_other is null or p_other = p_id or not exists (select 1 from public.profiles where id = p_other) then
    raise exception 'player not found';
  end if;
  if p_reason not in ('bad-words', 'bullying', 'cheating', 'unsafe', 'bad-name', 'other') then
    raise exception 'bad reason';
  end if;
  -- Reporting always blocks, even if the report itself is not stored again.
  perform public.block_player(p_id, p_secret, p_other);
  if exists (select 1 from app_private.reports where reporter = p_id and reported = p_other
             and created_at > now() - interval '1 day') then
    return 'already';
  end if;
  if (select count(*) from app_private.reports where reporter = p_id and created_at > now() - interval '1 day') >= 20 then
    return 'limit';
  end if;
  insert into app_private.reports (reporter, reported, reason, details, context)
  values (p_id, p_other, p_reason, left(nullif(btrim(coalesce(p_details, '')), ''), 500), left(nullif(btrim(coalesce(p_context, '')), ''), 120));
  return 'reported';
end $$;

-- Friend requests: refuse when blocked. If they blocked you, it quietly looks sent.
create or replace function public.send_friend_request(p_id uuid, p_secret text, p_to uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare v_req public.friend_requests;
begin
  perform app_private.check_player(p_id, p_secret);
  if p_to = p_id then return 'self'; end if;
  if not exists (select 1 from public.profiles where id = p_to) then return 'not-found'; end if;
  if exists (select 1 from app_private.blocks where user_id = p_id and blocked_id = p_to) then return 'blocked'; end if;
  if exists (select 1 from app_private.blocks where user_id = p_to and blocked_id = p_id) then return 'sent'; end if;
  if exists (select 1 from public.friend_requests where status = 'accepted'
             and ((from_id = p_id and to_id = p_to) or (from_id = p_to and to_id = p_id))) then return 'already-friends'; end if;
  select * into v_req from public.friend_requests where from_id = p_to and to_id = p_id and status = 'pending' limit 1;
  if found then
    update public.friend_requests set status = 'accepted' where id = v_req.id;
    return 'accepted';
  end if;
  if exists (select 1 from public.friend_requests where from_id = p_id and to_id = p_to and status = 'pending') then return 'already-sent'; end if;
  insert into public.friend_requests (from_id, to_id) values (p_id, p_to);
  return 'sent';
end $$;

-- Search: players who blocked you don't show up; players you blocked are marked.
create or replace function public.find_players(p_id uuid, p_secret text, p_query text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare q text := lower(btrim(coalesce(p_query, '')));
begin
  perform app_private.check_player(p_id, p_secret);
  if length(q) < 2 then return '[]'::jsonb; end if;
  q := replace(replace(replace(q, '\', ''), '%', ''), '_', '\_');
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.exact desc, x.name)
    from (
      select p.id, p.name, p.username, p.avatar, p.friend_code, p.plus_until,
             (lower(p.username) = q or p.friend_code = upper(q)) as exact,
             case
               when exists (select 1 from app_private.blocks b where b.user_id = p_id and b.blocked_id = p.id) then 'blocked'
               when exists (select 1 from public.friend_requests r where r.status = 'accepted'
                            and ((r.from_id = p_id and r.to_id = p.id) or (r.from_id = p.id and r.to_id = p_id))) then 'friend'
               when exists (select 1 from public.friend_requests r where r.status = 'pending' and r.from_id = p_id and r.to_id = p.id) then 'sent'
               when exists (select 1 from public.friend_requests r where r.status = 'pending' and r.from_id = p.id and r.to_id = p_id) then 'incoming'
               else null
             end as relation
      from public.profiles p
      where p.id <> p_id
        and not exists (select 1 from app_private.blocks b where b.user_id = p.id and b.blocked_id = p_id)
        and (lower(p.username) like q || '%' or lower(p.name) like q || '%' or p.friend_code = upper(q))
      order by (lower(p.username) = q or p.friend_code = upper(q)) desc, p.name
      limit 8
    ) x), '[]'::jsonb);
end $$;

revoke all on function app_private.is_blocked_pair(uuid, uuid) from public, anon, authenticated;
