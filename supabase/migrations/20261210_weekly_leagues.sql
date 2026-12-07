-- Weekly leagues: Bronze → Silver → Gold → Platinum → Diamond.
-- Every XP you earn this week (Monday to Sunday, India time) counts. You join a group of 20
-- in your league the first time you earn XP in a week. At the end of the week the top 5 move up
-- and the bottom 5 move down; 1st/2nd/3rd win 30/20/10 Gems. Empty places in a group are
-- filled by computer rivals (always shown with 🤖) whose XP grows through the week.

create table if not exists app_private.league_members (
  week date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tier int not null check (tier between 0 and 4),
  grp int not null,
  xp int not null default 0,
  joined_at timestamptz not null default now(),
  settled boolean not null default false,
  primary key (week, user_id)
);
create index if not exists league_members_group_idx on app_private.league_members (week, tier, grp);
create index if not exists league_members_user_idx on app_private.league_members (user_id, week);

create table if not exists app_private.league_status (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  tier int not null default 0 check (tier between 0 and 4),
  last jsonb
);

alter table app_private.league_members enable row level security;
alter table app_private.league_status enable row level security;

-- Monday of this week, India time.
create or replace function app_private.league_week(p_at timestamptz default now())
returns date language sql stable set search_path to '' as $$
  select (date_trunc('week', p_at at time zone 'Asia/Kolkata'))::date;
$$;

create or replace function app_private.league_start(p_week date)
returns timestamptz language sql stable set search_path to '' as $$
  select (p_week::timestamp at time zone 'Asia/Kolkata');
$$;

-- Computer rivals for a group: same names/XP for everyone who looks at the group.
create or replace function app_private.league_bots(p_week date, p_tier int, p_grp int, p_n int, p_at timestamptz)
returns table (seed bigint, xp int) language sql stable set search_path to '' as $$
  with h as (
    select (hashtext(p_week::text || ':' || p_tier || ':' || p_grp || ':' || i)::bigint + 2147483648) as seed
    from generate_series(1, greatest(p_n, 0)) as i
  ), f as (
    select h.seed,
      (array[300, 600, 1000, 1500, 2200])[p_tier + 1] * (0.25 + (h.seed % 1000) / 1000.0 * 1.55) as final,
      0.7 + ((h.seed / 1000) % 60) / 100.0 as curve,
      least(1.0, greatest(0.0, extract(epoch from (p_at - app_private.league_start(p_week))) / (7 * 86400.0))) as frac
    from h
  )
  select f.seed, floor(f.final * power(f.frac, f.curve))::int from f;
$$;

-- Everyone in a group (players and computer rivals), best first.
create or replace function app_private.league_rows(p_week date, p_tier int, p_grp int, p_at timestamptz)
returns table (user_id uuid, name text, avatar jsonb, xp int, bot boolean, seed bigint, joined timestamptz, rk int)
language sql stable set search_path to '' as $$
  with h as (
    select m.user_id, p.name, p.avatar, m.xp, m.joined_at
    from app_private.league_members m join public.profiles p on p.id = m.user_id
    where m.week = p_week and m.tier = p_tier and m.grp = p_grp
  ), n as (select greatest(0, 20 - count(*))::int as n from h),
  allrows as (
    select h.user_id, h.name, h.avatar, h.xp, false as bot, null::bigint as seed, h.joined_at as joined from h
    union all
    select null, null, null, b.xp, true, b.seed, null from n, app_private.league_bots(p_week, p_tier, p_grp, n.n, p_at) b
  )
  select a.*, (row_number() over (order by a.xp desc, a.bot, a.joined, a.seed))::int from allrows a;
$$;

-- Finish any past week for this player: move up/down and hand out prizes.
create or replace function app_private.league_settle(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare
  m app_private.league_members;
  v_cur date := app_private.league_week();
  v_rank int; v_new int; v_gems int;
begin
  for m in select * from app_private.league_members where user_id = p_id and week < v_cur and not settled order by week loop
    select r.rk into v_rank from app_private.league_rows(m.week, m.tier, m.grp, app_private.league_start(m.week + 7)) r where r.user_id = p_id;
    v_rank := coalesce(v_rank, 20);
    v_new := m.tier + case when v_rank <= 5 and m.tier < 4 then 1 when v_rank > 15 and m.tier > 0 then -1 else 0 end;
    v_gems := case v_rank when 1 then 30 when 2 then 20 when 3 then 10 else 0 end;
    if v_gems > 0 then
      update public.wallets set gems = gems + v_gems where user_id = p_id;
    end if;
    insert into app_private.league_status (user_id, tier, last)
    values (p_id, v_new, jsonb_build_object('week', m.week, 'tier', m.tier, 'newTier', v_new, 'rank', v_rank, 'xp', m.xp, 'gems', v_gems))
    on conflict (user_id) do update set tier = excluded.tier, last = excluded.last;
    update app_private.league_members set settled = true where week = m.week and user_id = p_id;
  end loop;
end $$;

-- Count XP towards this week's league (joining a group the first time).
create or replace function app_private.league_add(p_id uuid, p_xp int)
returns void language plpgsql security definer set search_path to '' as $$
declare v_week date := app_private.league_week(); v_tier int; v_grp int;
begin
  if coalesce(p_xp, 0) <= 0 then return; end if;
  update app_private.league_members set xp = xp + p_xp where week = v_week and user_id = p_id;
  if found then return; end if;
  perform app_private.league_settle(p_id);
  select tier into v_tier from app_private.league_status where user_id = p_id;
  v_tier := coalesce(v_tier, 0);
  perform pg_advisory_xact_lock(hashtext('league:' || v_week::text || ':' || v_tier));
  select grp into v_grp from app_private.league_members
   where week = v_week and tier = v_tier group by grp having count(*) < 20 order by grp limit 1;
  if v_grp is null then
    select coalesce(max(grp), 0) + 1 into v_grp from app_private.league_members where week = v_week and tier = v_tier;
  end if;
  insert into app_private.league_members (week, user_id, tier, grp, xp) values (v_week, p_id, v_tier, v_grp, p_xp)
  on conflict (week, user_id) do update set xp = app_private.league_members.xp + excluded.xp;
end $$;

-- XP now also counts for the weekly league.
create or replace function app_private.add_xp(p_id uuid, p_xp integer)
returns integer language plpgsql security definer set search_path to '' as $$
declare v_before int; v_after int;
begin
  select app_private.level_of(xp) into v_before from public.progress where user_id = p_id for update;
  update public.progress set xp = xp + greatest(p_xp, 0), updated_at = now() where user_id = p_id;
  select app_private.level_of(xp) into v_after from public.progress where user_id = p_id;
  if v_after > v_before then
    update public.wallets set gems = gems + 5 * (v_after - v_before) where user_id = p_id;
  end if;
  if p_xp > 0 then
    insert into public.season_pass (user_id, season, xp) values (p_id, app_private.season_id(), p_xp)
    on conflict (user_id, season) do update set xp = public.season_pass.xp + excluded.xp, updated_at = now();
    perform app_private.league_add(p_id, p_xp);
  end if;
  return greatest(v_after - v_before, 0);
end $$;

-- Your league this week, and how last week went.
create or replace function public.league_board(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_week date;
  m app_private.league_members;
  v_tier int; v_last jsonb; v_rows jsonb := '[]'::jsonb;
begin
  perform app_private.check_player(p_id, p_secret);
  perform app_private.league_settle(p_id);
  v_week := app_private.league_week();
  select * into m from app_private.league_members where week = v_week and user_id = p_id;
  select tier, last into v_tier, v_last from app_private.league_status where user_id = p_id;
  if m.user_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'userId', r.user_id, 'name', r.name, 'avatar', r.avatar, 'xp', r.xp, 'bot', r.bot,
      'seed', r.seed, 'me', coalesce(r.user_id = p_id, false), 'rank', r.rk) order by r.rk), '[]'::jsonb)
      into v_rows
      from app_private.league_rows(v_week, m.tier, m.grp, now()) r;
  end if;
  return jsonb_build_object(
    'week', v_week,
    'endsAt', app_private.league_start(v_week + 7),
    'tier', coalesce(m.tier, v_tier, 0),
    'joined', m.user_id is not null,
    'rows', v_rows,
    'promote', 5,
    'demote', 5,
    'last', v_last);
end $$;

revoke all on function app_private.league_week(timestamptz) from public, anon, authenticated;
revoke all on function app_private.league_start(date) from public, anon, authenticated;
revoke all on function app_private.league_bots(date, int, int, int, timestamptz) from public, anon, authenticated;
revoke all on function app_private.league_rows(date, int, int, timestamptz) from public, anon, authenticated;
revoke all on function app_private.league_settle(uuid) from public, anon, authenticated;
revoke all on function app_private.league_add(uuid, int) from public, anon, authenticated;
grant execute on function public.league_board(uuid, text) to anon, authenticated;
