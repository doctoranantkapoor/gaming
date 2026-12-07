-- Sports games (penalties, basketball, archery…) and classic board/card games give XP like Ludo.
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
  if p_mode not in ('race','coins','tag','battle','quiz','hill','survival','ludo','puzzle','cricket','snakes','carrom','sports','classic') then raise exception 'bad_mode'; end if;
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
     and p_score between -100000 and 100000 and p_mode in ('race','coins','battle','quiz','hill','puzzle','cricket')
     and (p_mode <> 'race' or p_finished)
     -- Cricket: 12 balls can't make more than 72 runs.
     and (p_mode <> 'cricket' or p_score between 0 and 72) then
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
