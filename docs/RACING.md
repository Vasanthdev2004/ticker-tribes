# Race the Weekend

Select a track in the garage at `/race`. The regular Start race button keeps grid races and time trials local. The game also works with the online service unavailable.

## Playing online

Choose Multiplayer and enter a public name. Create a room and share its invite link or eight-character code. The host starts when two to four drivers are in the lobby. Each player needs a separate browser profile or device. Ranked solo starts immediately with the same rules and no opponents.

Live races are non-contact. Steering, braking, boost, barriers and candles all affect your run. The room clock continues when a tab loses focus. Use the exit button twice to leave. A connection gap over 25 seconds ends an unfinished run. A race lasts up to five minutes. The lobby passes to the next driver when its host leaves.

Open `/race?board=1&army=NVDA` for the global top 20 and your personal place. TSLA and SNDK have separate boards because their courses differ in length. The fastest finish per driver and track counts. Equal times share a rank. Online names, short tags and times are public. An HTTP-only cookie identifies each browser. Clearing it creates a new identity and does not remove an existing score. There is no wallet link, prize, reward or effect on a Weekend War.

## Running the service

Apply [race.sql](../apps/web/lib/db/race.sql) to the web app's Postgres database and configure the same server-side `DATABASE_URL` used by Drops. No extra service or contract is needed. The SQL only adds race tables and indexes. Rooms expire after 15 minutes. A new room creation cleans up expired rows. Times persist independently.

`/api/race` receives incremental batches of input masks. The server simulates the same fixed 120 Hz physics as the browser using [engine.js](../apps/web/public/race/engine.js), checks elapsed server time, ignores duplicate ticks and calculates the crossing time. It never accepts a client-supplied finishing time or position. The database commits a driver's last update and any faster time in one statement. Rival cars use smoothed estimates between server updates. Finishing order uses server times.

This is a casual leaderboard. Input replay cannot distinguish a human from automated controls, and browser identities are not unique people. Course and physics changes that affect times should start a new leaderboard season.
