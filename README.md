# PlayForge

A 3D game platform for the web (installable on phones as an app):

- **Play** player-made 3D games: obby races, coin rush, tag, fighting (Battle) and school quizzes (Quiz Run).
- **Join** live servers with a code or link, chat in the lobby, play together in real time.
- **Make friends** with friend codes, requests, online status and invites.
- **Create** your own games in the Studio: build a block world, pick the game type, write a story intro, add weather.
- **Stories & suspense**: cinematic intros, moods (adventure, suspense, funny, epic), heartbeat music in suspense games.
- **4D effects**: phone vibration and PS5/Xbox controller rumble, screen shake, weather (rain, snow, wind that pushes you, thunderstorms), day/night, tilt-to-look.

## Run it

```bash
npm install
npm run dev
```

`npm test` runs the physics, level-checker and multiplayer tests. `npm run build` makes the production site in `dist/`.

## How it's built

- `src/game/` – pure game logic: 3D block physics, level checker (proves levels are beatable), built-in games, avatars, sound, 4D feedback.
- `src/three/` – three.js renderer: lighting, bloom, shadows, characters, particles, weather.
- `src/net/room.ts` – multiplayer rooms: each player simulates themselves; one player (the host) referees coins, tags, punches, quiz answers and results, and hands over automatically if they leave.
- `src/backend/` – data and realtime. The current `LocalBackend` stores data on the device and syncs tabs/windows with BroadcastChannel. Playing across different devices needs an online backend (e.g. Supabase) implementing the same `Backend` interface.

## Accounts, Gems and payments

- **Accounts:** username + password (bcrypt), birthday, required gender (sets the free starting figure), optional email. No email verification; a recovery code resets a forgotten password.
- **Gems:** stored on the server. Free sources are small on purpose (daily reward, 1 Gem per round, free daily spin with published odds, max 500). Gems buy figures, wings, tools, hats, and game passes (creators earn 70% in Gems).
- **Real money (Cashfree, INR):** gem packs, bundles and single items. Supabase Edge Functions `create-checkout`, `confirm-payment` and `cashfree-webhook` (in `supabase/functions/`). Set these secrets in Supabase → Edge Functions → Secrets:
  - `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` = `production` (or `sandbox` to test)
  - In the Cashfree dashboard, add webhook URL `https://<project>.supabase.co/functions/v1/cashfree-webhook`.
- **Invite & earn:** `?ref=<friend code>` links give the new player and the inviter 50 Gems each (capped).

## PlayForge Plus

Prepaid membership passes (no surprise auto-renewal): 1 month ₹149, 3 months ₹399, 12 months ₹1,299 (`public.plus_plans`).
Members get 450 Gems every 30 days (claimed on the Plus page), 10% off Gem Shop items and game passes, 2 daily spins,
double daily reward, the exclusive Plus Aura and a gold PLUS name tag. All perks are enforced on the server
(`is_plus`, `claim_plus_gems`, `buy_item`, `buy_pass`, `spin_wheel`, `avatar_allowed`); paying for a plan goes through the same
Cashfree checkout and `fulfil_order` extends `profiles.plus_until`.
