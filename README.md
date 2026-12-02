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
