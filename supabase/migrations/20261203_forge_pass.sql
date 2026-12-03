-- Forge Pass: a monthly season pass. XP earned in a month fills 30 tiers.
-- Free track for everyone; Premium track bought with Gems (or included with Plus).

alter table public.shop_items add column if not exists pass_only boolean not null default false;
insert into public.shop_items (id, name, kind, price, pass_only) values
  ('hat:flame', 'Flame crown', 'hat', 999, true),
  ('hat:viking', 'Viking helmet', 'hat', 999, true),
  ('hat:star', 'Star halo', 'hat', 999, true)
on conflict (id) do update set pass_only = true, amount_cents = null, price_inr = null;

create table if not exists public.season_pass (
  user_id uuid not null references public.profiles(id) on delete cascade,
  season text not null check (season ~ '^\d{4}-\d{2}$'),
  xp integer not null default 0 check (xp >= 0),
  premium boolean not null default false,
  claimed_free integer[] not null default '{}',
  claimed_premium integer[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, season)
);
alter table public.season_pass enable row level security;

create or replace function app_private.season_id()
returns text language sql stable set search_path = '' as $$ select to_char(current_date, 'YYYY-MM') $$;

-- Rewards per tier (must match src/game/pass.ts).
create or replace function app_private.pass_rewards()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object(
    'tier', t,
    'free', case
      when t = 15 then jsonb_build_object('item', 'hat:headphones')
      when t = 30 then jsonb_build_object('gems', 25)
      when t % 3 = 0 then jsonb_build_object('gems', 5)
      else null end,
    'premium', case t
      when 5 then jsonb_build_object('item', 'tool:wand')
      when 10 then jsonb_build_object('item', 'hat:flame')
      when 15 then jsonb_build_object('item', 'back:cape')
      when 20 then jsonb_build_object('item', 'hat:viking')
      when 25 then jsonb_build_object('item', 'tool:sword')
      when 30 then jsonb_build_object('item', 'hat:star')
      else jsonb_build_object('gems', 10) end) order by t)
  from generate_series(1, 30) t
$$;

create or replace function app_private.pass_json(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.season_pass; v_season text := app_private.season_id(); v_plus boolean := app_private.is_plus(p_id); v_tier int;
begin
  select * into v from public.season_pass where user_id = p_id and season = v_season;
  v_tier := least(30, coalesce(v.xp, 0) / 400);
  return jsonb_build_object(
    'season', v_season,
    'name', (array['New Year Blast','Love Bug','Color Splash','Spring Sprint','Sunburst','Monsoon Rush',
                   'Jungle Jam','Sky High','Robo Revolt','Spooky Season','Festival of Lights','Frost Fest'])[extract(month from current_date)::int],
    'endsAt', (extract(epoch from (date_trunc('month', current_date) + interval '1 month')::timestamptz) * 1000)::bigint,
    'xp', coalesce(v.xp, 0), 'tier', v_tier, 'tierXp', 400, 'maxTier', 30,
    'bought', coalesce(v.premium, false), 'plus', v_plus, 'premium', coalesce(v.premium, false) or v_plus,
    'price', 400, 'tierPrice', 50,
    'claimedFree', to_jsonb(coalesce(v.claimed_free, '{}'::int[])),
    'claimedPremium', to_jsonb(coalesce(v.claimed_premium, '{}'::int[])));
end $$;

-- Every bit of XP also fills this month's pass.
create or replace function app_private.add_xp(p_id uuid, p_xp int)
returns int language plpgsql security definer set search_path = '' as $$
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
  end if;
  return greatest(v_after - v_before, 0);
end $$;

create or replace function public.my_pass(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  return app_private.pass_json(p_id);
end $$;

create or replace function public.buy_premium_pass(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_season text := app_private.season_id();
begin
  perform app_private.check_player(p_id, p_secret);
  insert into public.season_pass (user_id, season) values (p_id, v_season) on conflict do nothing;
  if exists (select 1 from public.season_pass where user_id = p_id and season = v_season and premium) then
    raise exception 'already_premium';
  end if;
  update public.wallets set gems = gems - 400 where user_id = p_id and gems >= 400;
  if not found then raise exception 'not_enough_gems'; end if;
  update public.season_pass set premium = true, updated_at = now() where user_id = p_id and season = v_season;
  return jsonb_build_object('pass', app_private.pass_json(p_id), 'wallet', public.my_wallet(p_id, p_secret));
end $$;

-- Skip ahead one tier for 50 Gems.
create or replace function public.buy_pass_tier(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_season text := app_private.season_id(); v_xp int;
begin
  perform app_private.check_player(p_id, p_secret);
  insert into public.season_pass (user_id, season) values (p_id, v_season) on conflict do nothing;
  select xp into v_xp from public.season_pass where user_id = p_id and season = v_season for update;
  if v_xp >= 30 * 400 then raise exception 'max_tier'; end if;
  update public.wallets set gems = gems - 50 where user_id = p_id and gems >= 50;
  if not found then raise exception 'not_enough_gems'; end if;
  update public.season_pass set xp = least(30 * 400, (xp / 400 + 1) * 400), updated_at = now()
  where user_id = p_id and season = v_season;
  return jsonb_build_object('pass', app_private.pass_json(p_id), 'wallet', public.my_wallet(p_id, p_secret));
end $$;

-- Claim one reward (p_tier + p_premium), or everything available when p_tier is null.
create or replace function public.claim_pass(p_id uuid, p_secret text, p_tier int default null, p_premium boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_season text := app_private.season_id(); v public.season_pass; v_tier int; v_prem boolean;
  r jsonb; track text; rew jsonb; v_gems int := 0; v_items text[] := '{}'; v_count int := 0;
begin
  perform app_private.check_player(p_id, p_secret);
  insert into public.wallets (user_id) values (p_id) on conflict do nothing;
  insert into public.season_pass (user_id, season) values (p_id, v_season) on conflict do nothing;
  select * into v from public.season_pass where user_id = p_id and season = v_season for update;
  v_tier := least(30, v.xp / 400);
  v_prem := v.premium or app_private.is_plus(p_id);
  if p_tier is not null and (p_tier < 1 or p_tier > v_tier) then raise exception 'tier_locked'; end if;
  if p_tier is not null and p_premium and not v_prem then raise exception 'premium_needed'; end if;
  for r in select x from jsonb_array_elements(app_private.pass_rewards()) x where (x->>'tier')::int <= v_tier loop
    foreach track in array array['free', 'premium'] loop
      continue when p_tier is not null and ((r->>'tier')::int <> p_tier or (track = 'premium') <> coalesce(p_premium, false));
      rew := r->track;
      continue when rew is null or jsonb_typeof(rew) = 'null';
      continue when track = 'premium' and not v_prem;
      continue when track = 'free' and (r->>'tier')::int = any(v.claimed_free);
      continue when track = 'premium' and (r->>'tier')::int = any(v.claimed_premium);
      if rew ? 'gems' then
        v_gems := v_gems + (rew->>'gems')::int;
      elsif exists (select 1 from public.owned_items where user_id = p_id and item_id = rew->>'item') then
        v_gems := v_gems + 25; -- already had it: Gems instead
      else
        insert into public.owned_items (user_id, item_id) values (p_id, rew->>'item') on conflict do nothing;
        v_items := v_items || (rew->>'item');
      end if;
      if track = 'free' then v.claimed_free := v.claimed_free || (r->>'tier')::int;
      else v.claimed_premium := v.claimed_premium || (r->>'tier')::int; end if;
      v_count := v_count + 1;
    end loop;
  end loop;
  if p_tier is not null and v_count = 0 then raise exception 'already_claimed'; end if;
  update public.season_pass set claimed_free = v.claimed_free, claimed_premium = v.claimed_premium, updated_at = now()
  where user_id = p_id and season = v_season;
  if v_gems > 0 then update public.wallets set gems = gems + v_gems where user_id = p_id; end if;
  return jsonb_build_object('gems', v_gems, 'items', to_jsonb(v_items), 'count', v_count,
    'pass', app_private.pass_json(p_id), 'wallet', public.my_wallet(p_id, p_secret));
end $$;

-- Pass-only items can't be bought with Gems or money, and never show as the daily deal.
create or replace function public.buy_item(p_id uuid, p_secret text, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_price int; v_deal jsonb := public.daily_deal(); v_plus_only boolean; v_pass_only boolean;
begin
  perform app_private.check_player(p_id, p_secret);
  select price, plus_only, pass_only into v_price, v_plus_only, v_pass_only from public.shop_items where id = p_item;
  if v_price is null then raise exception 'no_such_item'; end if;
  if v_plus_only then raise exception 'plus_only'; end if;
  if v_pass_only then raise exception 'pass_only'; end if;
  if v_deal->>'itemId' = p_item then v_price := (v_deal->>'dealPrice')::int; end if;
  if app_private.is_plus(p_id) then v_price := floor(v_price * 0.9)::int; end if;
  if exists (select 1 from public.owned_items where user_id = p_id and item_id = p_item) then return public.my_wallet(p_id, p_secret); end if;
  update public.wallets set gems = gems - v_price where user_id = p_id and gems >= v_price;
  if not found then raise exception 'not_enough_gems'; end if;
  insert into public.owned_items (user_id, item_id) values (p_id, p_item);
  return public.my_wallet(p_id, p_secret);
end $$;

create or replace function public.daily_deal()
returns jsonb language sql stable security definer set search_path = '' as $$
  with paid as (select id, name, price, row_number() over (order by id) - 1 as n, count(*) over () as c
                from public.shop_items where price > 0 and not pass_only)
  select jsonb_build_object('itemId', id, 'name', name, 'price', price, 'dealPrice', (price * 0.7)::int,
    'endsAt', (extract(epoch from (current_date + 1)::timestamptz) * 1000)::bigint)
  from paid where n = (extract(doy from current_date)::int % c);
$$;

create or replace function app_private.can_buy_item(p_user uuid, p_item text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shop_items where id = p_item and amount_cents is not null and not pass_only)
     and not exists (select 1 from public.owned_items where user_id = p_user and item_id = p_item);
$$;

revoke all on function app_private.pass_json(uuid) from public, anon, authenticated;
