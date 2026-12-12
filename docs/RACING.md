# Race the Weekend

Select a circuit in the [garage](https://ticker-tribes.vercel.app/race) by its picture or use the left and right arrow keys. Drag the car to look around it in 3D. Choose a paint colour, then select Grid race or Time trial and press Start race. The garage saves your choices and best times on this device. Local play works even when the online service is unavailable.

The car accelerates automatically. Steer with the arrow keys or A and D, brake with Down or S, and hold Space or W to boost. Touch controls appear on phones. The three marks beside Rally track green candles. Collect three for a Maxxing surge. A red candle resets the chain.

## Playing online

Choose Multiplayer and enter a public name. Each player needs a separate browser profile or device.

- **[Find a race](https://ticker-tribes.vercel.app/race?match=1)** puts everyone in a shared public queue on a random track. Keep the page open or use Cancel search to leave. After ten seconds alone, you get three labelled CPU rivals and a four-second starting countdown. If a second player joins first, the race stays human-only and the grid stays open for seven seconds or until four players have joined. If everyone else leaves before the grid locks, your ten-second timer starts over.
- **Private room** uses the track you chose in the garage. Share the invite link or eight-character code. The host starts when two to four drivers are in the lobby.
- **Ranked solo** starts immediately on the selected track with the same rules and no opponents.

Live races are non-contact. Steering, braking, boost, barriers and candles all affect your run. The room clock continues when a tab loses focus. Use the exit button twice to leave. A connection gap over 25 seconds ends an unfinished run. A race lasts up to five minutes. The lobby passes to the next driver when its host leaves.

Open `/race?board=1&army=NVDA` for the global top 20 and your personal place. TSLA and SNDK have separate boards because their courses differ in length. The fastest finish per driver and track counts. Equal times share a rank. Online names, short tags and times are public. An HTTP-only cookie identifies each browser. Clearing it creates a new identity and does not remove an existing score. There is no wallet link, prize, reward or effect on a Weekend War.

## Running the service

Apply [race.sql](../apps/web/lib/db/race.sql) to the web app's Postgres database and configure the same server-side `DATABASE_URL` used by Drops. No extra service or contract is needed. The SQL only adds race tables and indexes. Rooms expire after 15 minutes. A new room creation cleans up expired rows. Times persist independently.

While searching, clients send regular check-ins. The server releases a waiting slot after six seconds without a check-in. The reserved `_queue` row in `ticker_race_rooms` holds the open grid. A revision check protects simultaneous arrivals and cancellations. Starting the race moves the row to its permanent room code, freeing the queue for the next group. Invite joins and host start requests cannot change a public grid.

`/api/race` receives incremental batches of input masks. The server simulates the same fixed 120 Hz physics as the browser using [engine.js](../apps/web/public/race/engine.js), checks elapsed server time, ignores duplicate ticks and calculates the crossing time. It never accepts a client-supplied finishing time or position. The database commits a driver's last update and any faster time in one statement. Remote cars use smoothed estimates between server updates.

CPU rivals run locally with the same driving physics. Their simulated times appear only in that race's results. They use no server slots and never enter the leaderboard. Your own time still goes through server verification.

This is a casual leaderboard. Input replay cannot distinguish a human from automated controls, and browser identities are not unique people. Course and physics changes that affect times should start a new leaderboard season.

## Interface assets

The circuit thumbnails and share image are captures from the game engine. The garage uses the site's motion library and local Latin subsets of [Urbanist](https://fonts.google.com/specimen/Urbanist) and [DM Mono](https://fonts.google.com/specimen/DM+Mono). Both font licenses are in [public/race](../apps/web/public/race).
