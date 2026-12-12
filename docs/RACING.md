# Race the Weekend

Select a circuit in the [garage](https://ticker-tribes.vercel.app/race) by its picture or use the left and right arrow keys. Drag the car to look around it in 3D. Choose a paint colour, then select Grid race or Time trial and press Start race. The garage saves your choices and best times on this device. Local play works even when the online service is unavailable.

**Grid race** lets you set a public driver name and choose Easy, Medium or Hard before the countdown. The garage remembers your name for future Grid and multiplayer races. Medium is the default. The setting changes how early the bots react, how fast they take corners and when they use boost. Choose **Rematch** to change it for the next run. Time trials and relays skip this choice.

Cross the line in a Grid race to submit your run automatically. The finish screen shows your place against the bots and your **Global** rank against players on the same track and difficulty. Select **Leaderboard** to see their best times. A slower run preserves your previous verified best. Your device best includes all difficulties, even when offline. If the finish request fails, use **Retry** before leaving the results. Races without a server entry, runs over five minutes and old local records stay on this device.

Select a circuit and difficulty on the leaderboard, then choose **Copy link**. For example, [TSLA on Medium](https://ticker-tribes.vercel.app/race?army=TSLA&board=1&difficulty=medium) opens Red Canyon even if the visitor last raced Night Port. The address bar follows each selection. Online has a separate board.

Use **Explore map** to preview the route, inspect the army scores and plan your approach to each gate. After a race, **Review lap** shows the lane, speed and outcome for each gate you reached.

The car accelerates automatically. Steer with the arrow keys or A and D, brake with Down or S, and hold Space or W to boost. Touch controls appear on phones. The three marks beside Rally track green candles. Collect three for a Maxxing surge. A red candle resets the chain.

## Pass the Wheel

Use **Pass the Wheel** on the homepage, or open [the NVDAc relay](https://ticker-tribes.vercel.app/race?relay=start). The pilot runs on Palm Coast. Other modes and the solo leaderboard stay separate.

1. Start on the public site and share its original link. The signature and invitation are bound to that origin. A link created on a local server or a preview domain cannot be moved to production.
2. Drive to the first simulation tick at or beyond 2,376 m. The opening leg stays in this tab until publication. Choose a public name and sign a message to publish the replay, wallet, balance and proof. The server checks at least $1 of NVDAc at the same finalized Base block before and after signing. Requests expire after ten minutes. A failed check leaves the drive available to retry.
3. Copy the invitation. Each guest can watch the approach, inspect the proof and choose a public name without a wallet. Hold a steering direction through the countdown. The centre candle at 2,592 m can complete a three-candle streak. The hour 42 change on the chart is in army points.
4. At 3,672 m, share the result link. **Beat this split** starts another attempt with the same car. **Replay lap** plays both legs at 4× speed. Only the two driving intervals count, with the regular finish-line correction. The fastest pair appears on `/army/NVDA` until the first Friday at 21:00 UTC after the handoff was published.

Before deployment, apply [relay.sql](../apps/web/lib/db/relay.sql) once to the web app's Postgres database. The migration adds an independent table and indexes. With `DATABASE_URL` set, server instances share unsigned verification tickets, immutable invitations and finishes. A new ticket clears expired tickets. Exact retries share one finish ID. Expiry removes board eligibility but leaves replays available. Bump `VERSION` in `public/race/relay-core.js` whenever the course or physics change. Old links then show a retirement message.

Without a database, local servers use the ignored `.relay-data` directory or `RELAY_DATA_DIR` on a filesystem that supports hard links. Vercel hides relay entry points and refuses to store files without a database. To check the deployment, a GET to `/api/race/relay?id=000000000000000000000000` should return 404 for a missing invitation. A 503 indicates an unavailable service. To verify a complete public relay, publish a fresh drive with an eligible wallet, finish it on a second device, then open the replay and the [NVDA page](https://ticker-tribes.vercel.app/army/NVDA).

The server replays inputs at 120 Hz and uses the Cup RPC configuration. Proof covers the wallet holding and the server checks the recorded inputs. Neither proves that two distinct people drove. There are no rewards, recruits or Weekend War points. Ask players before sharing their names in a demo.

## Playing online

Choose Multiplayer and enter a public name. Each player needs a separate browser profile or device.

- **[Find a race](https://ticker-tribes.vercel.app/race?match=1)** puts everyone in a shared public queue on a random track. Keep the page open or use Cancel search to leave. After ten seconds alone, you get three labelled CPU rivals and a four-second starting countdown. If a second player joins first, the race stays human-only and the grid stays open for seven seconds or until four players have joined. If everyone else leaves before the grid locks, your ten-second timer starts over.
- **Private room** uses the track you chose in the garage. Share the invite link or eight-character code. The host starts when two to four drivers are in the lobby.
- **Ranked solo** starts immediately on the selected track with the same rules and no opponents.

Live races are non-contact. Steering, braking, boost, barriers and candles all affect your run. The room clock continues when a tab loses focus. Use the exit button twice to leave. A connection gap over 25 seconds ends an unfinished run. A race lasts up to five minutes. The lobby passes to the next driver when its host leaves.

Open the [NVDA leaderboard](https://ticker-tribes.vercel.app/race?board=1&army=NVDA&difficulty=medium) for the global top 20 and your personal place. Switch between NVDA, TSLA and SNDK and choose Easy, Medium, Hard or Online. Online keeps the existing multiplayer and ranked solo results. Each board counts one best time per browser identity. Equal times share a rank. Online names, short tags and times are public. An HTTP-only cookie identifies each browser. Clearing it creates a new identity and does not remove an existing score. There is no wallet link, prize, reward or effect on a Weekend War.

## Running the service

Apply [race.sql](../apps/web/lib/db/race.sql) to the web app's Postgres database and configure the same server-side `DATABASE_URL` used by Drops. No extra service or contract is needed. The SQL only adds race tables and indexes. Rooms expire after 15 minutes. A new room creation cleans up expired rows. Times persist independently.

While searching, clients send regular check-ins. The server releases a waiting slot after six seconds without a check-in. The reserved `_queue` row in `ticker_race_rooms` holds the open grid. A revision check protects simultaneous arrivals and cancellations. Starting the race moves the row to its permanent room code, freeing the queue for the next group. Invite joins and host start requests cannot change a public grid.

Grid races send `gridStart` at countdown and `gridFinish` at the line to `/api/race`. Each start binds the circuit, difficulty, name and paint to a short-lived ticket owned by the browser. The shared [Grid simulation](../apps/web/public/race/grid.js) replays one hex control mask per tick, including drafting, collisions and passes. Only a complete input log ending at the first crossing is accepted. The ticket stores a digest for retries. Grid boards use the existing course column with suffixes `:E`, `:M` and `:H`. A GET request with `course=NVDA&difficulty=hard` reads the Hard board. Omitting difficulty reads the original Online board.

For online play, `/api/race` receives incremental batches of input masks. The server simulates the same fixed 120 Hz physics as the browser using [engine.js](../apps/web/public/race/engine.js), checks elapsed server time, ignores duplicate ticks and calculates the crossing time. It never accepts a client-supplied finishing time or position. The database commits a driver's last update and any faster time in one statement. Remote cars use smoothed estimates between server updates.

The bot difficulty selector in Multiplayer shares your Grid race preference. It only affects the three fallback drivers. CPU rivals run locally with the same driving physics. Their simulated times appear only in that race's results. They use no server slots and never enter the leaderboard. Your own time still goes through server verification.

This is a casual leaderboard. Input replay cannot distinguish a human from automated controls, and browser identities are not unique people. Course and physics changes that affect times should start a new leaderboard season.

## Interface assets

The circuit thumbnails and share image are captures from the game engine. The garage uses the site's motion library and local Latin subsets of [Urbanist](https://fonts.google.com/specimen/Urbanist) and [DM Mono](https://fonts.google.com/specimen/DM+Mono). Both font licenses are in [public/race](../apps/web/public/race).
