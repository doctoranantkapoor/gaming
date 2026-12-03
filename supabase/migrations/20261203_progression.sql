-- Player progression: levels & XP, daily quests, play streaks, badges and leaderboards.
-- Everything is written through SECURITY DEFINER functions that check the player's session.

create table if not exists public.progress (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  games integer not null default 0,
  wins integer not null default 0,
  totals jsonb not null default '{}'::jsonb,
  modes_played text[] not null default '{}',
  badges text[] not null default '{}',
  quest_day date,
  quest_stats jsonb not null default '{}'::jsonb,
  quest_claimed text[] not null default '{}',
  xp_day date,
  xp_rounds integer not null default 0,
  streak integer not null default 0,
  best_streak integer not null default 0,
  streak_day date,
  last_round_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;
create index if not exists progress_xp_idx on public.progress (xp desc);

create table if not exists public.game_scores (
  game_id text not null check (char_length(game_id) between 1 and 64),
  user_id uuid not null references public.profiles(id) on delete cascade,
  score double precision not null,
  label text not null check (char_length(label) <= 40),
  updated_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
alter table public.game_scores enable row level security;
create index if not exists game_scores_rank_idx on public.game_scores (game_id, score desc);

-- XP needed to reach level L is 50 * L * (L - 1): 100, 300, 600, 1000 ...
create or replace function app_private.level_of(p_xp integer)
returns integer language sql immutable set search_path = '' as $$
  select greatest(1, floor((1 + sqrt(1 + 0.08 * greatest(p_xp, 0)::numeric)) / 2)::int)
$$;

create or replace function app_private.quest_defs()
returns jsonb language sql immutable set search_path = '' as $$
  select '[
    {"id":"play3","stat":"rounds","goal":3,"gems":3,"xp":60},
    {"id":"win1","stat":"wins","goal":1,"gems":5,"xp":100},
    {"id":"podium2","stat":"podium","goal":2,"gems":4,"xp":80},
    {"id":"coins20","stat":"coins","goal":20,"gems":4,"xp":80},
    {"id":"ko5","stat":"kos","goal":5,"gems":4,"xp":80},
    {"id":"finish2","stat":"finishes","goal":2,"gems":4,"xp":80},
    {"id":"quiz5","stat":"quiz","goal":5,"gems":4,"xp":80},
    {"id":"modes3","stat":"modes","goal":3,"gems":5,"xp":100},
    {"id":"online1","stat":"online","goal":1,"gems":5,"xp":100}
  ]'::jsonb
$$;

-- Today's three quests: always "play 3 rounds", plus two picked per player per day.
create or replace function app_private.todays_quests(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_agg(q order by ord)
  from (
    select q, 0 as ord from jsonb_array_elements(app_private.quest_defs()) q where q->>'id' = 'play3'
    union all
    select q, row_number() over (order by md5(p_id::text || current_date::text || (q->>'id')))
    from jsonb_array_elements(app_private.quest_defs()) q where q->>'id' <> 'play3'
  ) t
  where ord <= 2
$$;

create or replace function app_private.badge_defs()
returns text[] language sql immutable set search_path = '' as $$
  select array['first_game','first_win','wins10','wins50','games50','games200','coins100','kos50',
               'finishes10','quiz50','streak3','streak7','level5','level10','level25','social10','allmodes']
$$;

-- Give any badges the player has just earned (+5 Gems each). Returns the new badge ids.
create or replace function app_private.award_badges(p_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare v public.progress; v_lvl int; v_earned text[] := '{}'; v_new text[];
begin
  select * into v from public.progress where user_id = p_id for update;
  if not found then return '{}'; end if;
  v_lvl := app_private.level_of(v.xp);
  if v.games >= 1 then v_earned := array_append(v_earned, 'first_game'); end if;
  if v.wins >= 1 then v_earned := array_append(v_earned, 'first_win'); end if;
  if v.wins >= 10 then v_earned := array_append(v_earned, 'wins10'); end if;
  if v.wins >= 50 then v_earned := array_append(v_earned, 'wins50'); end if;
  if v.games >= 50 then v_earned := array_append(v_earned, 'games50'); end if;
  if v.games >= 200 then v_earned := array_append(v_earned, 'games200'); end if;
  if coalesce((v.totals->>'coins')::int, 0) >= 100 then v_earned := array_append(v_earned, 'coins100'); end if;
  if coalesce((v.totals->>'kos')::int, 0) >= 50 then v_earned := array_append(v_earned, 'kos50'); end if;
  if coalesce((v.totals->>'finishes')::int, 0) >= 10 then v_earned := array_append(v_earned, 'finishes10'); end if;
  if coalesce((v.totals->>'quiz')::int, 0) >= 50 then v_earned := array_append(v_earned, 'quiz50'); end if;
  if v.best_streak >= 3 then v_earned := array_append(v_earned, 'streak3'); end if;
  if v.best_streak >= 7 then v_earned := array_append(v_earned, 'streak7'); end if;
  if v_lvl >= 5 then v_earned := array_append(v_earned, 'level5'); end if;
  if v_lvl >= 10 then v_earned := array_append(v_earned, 'level10'); end if;
  if v_lvl >= 25 then v_earned := array_append(v_earned, 'level25'); end if;
  if coalesce((v.totals->>'online')::int, 0) >= 10 then v_earned := array_append(v_earned, 'social10'); end if;
  if cardinality(v.modes_played) >= 7 then v_earned := array_append(v_earned, 'allmodes'); end if;
  select coalesce(array_agg(b), '{}') into v_new from unnest(v_earned) b where not (b = any(v.badges));
  if cardinality(v_new) > 0 then
    update public.progress set badges = badges || v_new where user_id = p_id;
    update public.wallets set gems = gems + 5 * cardinality(v_new) where user_id = p_id;
  end if;
  return v_new;
end $$;

-- Add XP; every level gained gives +5 Gems. Returns how many levels were gained.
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
  return greatest(v_after - v_before, 0);
end $$;

-- Start a fresh quest day if the date changed.
create or replace function app_private.roll_day(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.progress (user_id) values (p_id) on conflict do nothing;
  insert into public.wallets (user_id) values (p_id) on conflict do nothing;
  update public.progress set quest_day = current_date, quest_stats = '{}'::jsonb, quest_claimed = '{}'
  where user_id = p_id and quest_day is distinct from current_date;
  update public.progress set xp_day = current_date, xp_rounds = 0
  where user_id = p_id and xp_day is distinct from current_date;
end $$;

create or replace function app_private.progress_json(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.progress; v_lvl int;
begin
  select * into v from public.progress where user_id = p_id;
  if not found then
    return jsonb_build_object('xp', 0, 'level', 1, 'games', 0, 'wins', 0, 'streak', 0, 'bestStreak', 0,
      'badges', '[]'::jsonb, 'totals', '{}'::jsonb, 'modesPlayed', '[]'::jsonb, 'xpRoundsToday', 0,
      'quests', (select jsonb_agg(q || jsonb_build_object('have', 0, 'claimed', false)) from jsonb_array_elements(app_private.todays_quests(p_id)) q));
  end if;
  v_lvl := app_private.level_of(v.xp);
  return jsonb_build_object(
    'xp', v.xp, 'level', v_lvl, 'games', v.games, 'wins', v.wins,
    'streak', case when v.streak_day >= current_date - 1 then v.streak else 0 end,
    'bestStreak', v.best_streak,
    'badges', to_jsonb(v.badges), 'totals', v.totals, 'modesPlayed', to_jsonb(v.modes_played),
    'xpRoundsToday', case when v.xp_day = current_date then v.xp_rounds else 0 end,
    'quests', (
      select jsonb_agg(q || jsonb_build_object(
        'have', case when v.quest_day = current_date then coalesce((v.quest_stats->>(q->>'stat'))::int, 0) else 0 end,
        'claimed', v.quest_day = current_date and (q->>'id') = any(v.quest_claimed)))
      from jsonb_array_elements(app_private.todays_quests(p_id)) q));
end $$;

create or replace function public.my_progress(p_id uuid, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.check_player(p_id, p_secret);
  perform app_private.roll_day(p_id);
  return app_private.progress_json(p_id);
end $$;

create or replace function public.record_round(
  p_id uuid, p_secret text, p_game text, p_mode text, p_rank int, p_players int, p_humans int,
  p_coins int default 0, p_kos int default 0, p_quiz int default 0, p_finished boolean default false,
  p_score double precision default null, p_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.progress;
  v_players int := least(greatest(coalesce(p_players, 1), 1), 32);
  v_rank int; v_humans int;
  v_coins int := least(greatest(coalesce(p_coins, 0), 0), 200);
  v_kos int := least(greatest(coalesce(p_kos, 0), 0), 50);
  v_quiz int := least(greatest(coalesce(p_quiz, 0), 0), 50);
  v_win boolean; v_podium boolean; v_online boolean; v_first_today boolean;
  v_gain int := 0; v_levels int := 0; v_badges text[] := '{}'; v_stats jsonb; v_modes jsonb;
  v_gems_before int; v_gems_after int;
begin
  perform app_private.check_player(p_id, p_secret);
  if p_mode not in ('race','coins','tag','battle','quiz','hill','survival') then raise exception 'bad_mode'; end if;
  v_rank := least(greatest(coalesce(p_rank, 1), 1), v_players);
  v_humans := least(greatest(coalesce(p_humans, 1), 1), v_players);
  perform app_private.roll_day(p_id);
  select gems into v_gems_before from public.wallets where user_id = p_id;
  select * into v from public.progress where user_id = p_id for update;

  -- One round every few seconds at most.
  if v.last_round_at is not null and v.last_round_at > now() - interval '8 seconds' then
    return jsonb_build_object('gained', 0, 'levelUps', 0, 'badgesNew', '[]'::jsonb, 'gems', 0, 'progress', app_private.progress_json(p_id));
  end if;

  v_win := v_players > 1 and v_rank = 1;
  v_podium := v_players >= 3 and v_rank <= 3;
  v_online := v_humans >= 2;
  v_first_today := v.streak_day is distinct from current_date;

  -- Play streak: consecutive days with at least one round.
  update public.progress set
    streak = case when streak_day = current_date then streak when streak_day = current_date - 1 then streak + 1 else 1 end,
    streak_day = current_date
  where user_id = p_id;
  update public.progress set best_streak = greatest(best_streak, streak) where user_id = p_id;
  select * into v from public.progress where user_id = p_id;

  if v.xp_rounds < 30 then
    v_gain := 25
      + case when v_players > 1 then round(35.0 * (v_players - v_rank) / (v_players - 1))::int else 0 end
      + case when v_win then 20 else 0 end
      + least(v_coins, 30) + least(v_kos, 10) * 3 + least(v_quiz, 20) * 5
      + case when p_finished then 10 else 0 end
      + case when v_online then 10 else 0 end;
    v_gain := least(v_gain, 150);
    if v_first_today then v_gain := v_gain + 10 * least(v.streak, 7); end if;
  end if;

  v_modes := coalesce(v.quest_stats->'modeList', '[]'::jsonb);
  if not (v_modes ? p_mode) then v_modes := v_modes || to_jsonb(p_mode); end if;
  v_stats := v.quest_stats || jsonb_build_object(
    'rounds', coalesce((v.quest_stats->>'rounds')::int, 0) + 1,
    'wins', coalesce((v.quest_stats->>'wins')::int, 0) + v_win::int,
    'podium', coalesce((v.quest_stats->>'podium')::int, 0) + v_podium::int,
    'coins', coalesce((v.quest_stats->>'coins')::int, 0) + v_coins,
    'kos', coalesce((v.quest_stats->>'kos')::int, 0) + v_kos,
    'finishes', coalesce((v.quest_stats->>'finishes')::int, 0) + coalesce(p_finished, false)::int,
    'quiz', coalesce((v.quest_stats->>'quiz')::int, 0) + v_quiz,
    'online', coalesce((v.quest_stats->>'online')::int, 0) + v_online::int,
    'modeList', v_modes,
    'modes', jsonb_array_length(v_modes));

  update public.progress set
    games = games + 1,
    wins = wins + v_win::int,
    totals = totals || jsonb_build_object(
      'coins', coalesce((totals->>'coins')::int, 0) + v_coins,
      'kos', coalesce((totals->>'kos')::int, 0) + v_kos,
      'quiz', coalesce((totals->>'quiz')::int, 0) + v_quiz,
      'finishes', coalesce((totals->>'finishes')::int, 0) + coalesce(p_finished, false)::int,
      'podiums', coalesce((totals->>'podiums')::int, 0) + v_podium::int,
      'online', coalesce((totals->>'online')::int, 0) + v_online::int),
    modes_played = case when p_mode = any(modes_played) then modes_played else modes_played || p_mode end,
    quest_stats = v_stats,
    xp_rounds = xp_rounds + case when v_gain > 0 then 1 else 0 end,
    last_round_at = now()
  where user_id = p_id;

  v_levels := app_private.add_xp(p_id, v_gain);
  v_badges := app_private.award_badges(p_id);

  -- Personal best for this game's leaderboard (higher score is better).
  if p_game is not null and char_length(p_game) between 1 and 64 and p_score is not null
     and p_score between -100000 and 100000 and p_mode in ('race','coins','battle','quiz','hill')
     and (p_mode <> 'race' or p_finished) then
    insert into public.game_scores (game_id, user_id, score, label)
    values (p_game, p_id, p_score, left(coalesce(p_label, ''), 40))
    on conflict (game_id, user_id) do update set score = excluded.score, label = excluded.label, updated_at = now()
    where excluded.score > public.game_scores.score;
  end if;

  select gems into v_gems_after from public.wallets where user_id = p_id;
  return jsonb_build_object('gained', v_gain, 'levelUps', v_levels, 'badgesNew', to_jsonb(v_badges),
    'gems', greatest(coalesce(v_gems_after, 0) - coalesce(v_gems_before, 0), 0),
    'progress', app_private.progress_json(p_id));
end $$;

create or replace function public.claim_quest(p_id uuid, p_secret text, p_quest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.progress; q jsonb; v_levels int := 0; v_badges text[] := '{}';
begin
  perform app_private.check_player(p_id, p_secret);
  perform app_private.roll_day(p_id);
  select * into v from public.progress where user_id = p_id for update;
  select x into q from jsonb_array_elements(app_private.todays_quests(p_id)) x where x->>'id' = p_quest;
  if q is null then raise exception 'no_such_quest'; end if;
  if p_quest = any(v.quest_claimed) then raise exception 'already_claimed'; end if;
  if coalesce((v.quest_stats->>(q->>'stat'))::int, 0) < (q->>'goal')::int then raise exception 'not_done'; end if;
  update public.progress set quest_claimed = quest_claimed || p_quest where user_id = p_id;
  update public.wallets set gems = gems + (q->>'gems')::int where user_id = p_id;
  v_levels := app_private.add_xp(p_id, (q->>'xp')::int);
  v_badges := app_private.award_badges(p_id);
  return jsonb_build_object('levelUps', v_levels, 'badgesNew', to_jsonb(v_badges),
    'progress', app_private.progress_json(p_id), 'wallet', public.my_wallet(p_id, p_secret));
end $$;

-- Public boards (names and levels only).
create or replace function public.game_leaderboard(p_game text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('userId', s.user_id, 'name', p.name, 'avatar', p.avatar,
    'score', s.score, 'label', s.label, 'level', app_private.level_of(coalesce(g.xp, 0)),
    'plus', coalesce(p.plus_until > now(), false)) order by s.score desc, s.updated_at), '[]'::jsonb)
  from (select * from public.game_scores where game_id = p_game order by score desc, updated_at limit 10) s
  join public.profiles p on p.id = s.user_id
  left join public.progress g on g.user_id = s.user_id
$$;

create or replace function public.top_players(p_ids uuid[] default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('userId', g.user_id, 'name', p.name, 'avatar', p.avatar,
    'xp', g.xp, 'level', app_private.level_of(g.xp), 'wins', g.wins,
    'plus', coalesce(p.plus_until > now(), false)) order by g.xp desc), '[]'::jsonb)
  from (select * from public.progress
        where (p_ids is null or user_id = any(p_ids[1:200])) and xp > 0
        order by xp desc limit 20) g
  join public.profiles p on p.id = g.user_id
$$;

revoke all on function app_private.award_badges(uuid), app_private.add_xp(uuid, int), app_private.roll_day(uuid),
  app_private.progress_json(uuid) from public, anon, authenticated;
