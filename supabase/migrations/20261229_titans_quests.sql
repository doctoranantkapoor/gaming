-- Titans is now the only game, so "play 3 different kinds of game" can't be done any more.
-- The other quests keep their ids and stats (the game reports crates as coins, head shots as quiz
-- answers and top-5 places as finishes).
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
    {"id":"online1","stat":"online","goal":1,"gems":5,"xp":100}
  ]'::jsonb
$$;
