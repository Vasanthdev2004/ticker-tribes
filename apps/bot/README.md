# bot

Telegram bot for Ticker Tribes. It reads the indexer API only; it never touches wallets or funds.

## Commands

| Command | What it does |
| --- | --- |
| `/armies` | Army leaderboard (active holders, value held) |
| `/army NVDA` | One army (defaults to the group's adopted army) |
| `/war` | Weekend War score, or the countdown to the next war |
| `/me 0x…` | Army, soldier number, hold streak, recruits and recruit link |
| `/recruit 0x…` | Recruit link (to the adopted army in a group) |
| `/stats` | Totals |
| `/adopt NVDA`, `/unadopt` | A group admin makes the group an army's base: reports highlight that army and recruit links point to it |
| `/start`, `/stop`, `/help` | Turn scheduled posts on or off for the chat |

## Scheduled posts

Checked every minute. Each post has a key and goes out once, so restarts are safe (`src/schedule.ts`).

- **Daily war report** from 14:30 UTC (20:00 IST): leaderboard, last 24 hours of enlistments and defections (Basescan links), and the war state.
- **War start** once the indexer has the Friday 21:00 UTC baseline.
- **Live war score** on Saturday and Sunday from 14:30 UTC, in place of the daily report.
- **Final war report** once the indexer marks the war final (just after Monday 00:00 UTC).

Posts go to every subscribed chat (adopted army highlighted) and to `REPORT_CHAT_ID` if set. A chat that blocks or removes the bot is unsubscribed.

## Run

1. Create the bot with [@BotFather](https://t.me/BotFather) and copy the token. For groups, keep privacy mode on: the bot only needs commands.
2. `cp .env.example .env` and fill it in. Run the indexer.
3. `pnpm --filter bot start` (Node 24 loads no `.env` by itself: `node --env-file=.env` or set the variables in your host).

State (subscribed chats, adopted armies, sent posts) is one JSON file, `BOT_STATE_FILE`. Run one bot process, on a disk that survives restarts.

## Check without Telegram

```bash
pnpm --filter bot test
INDEXER_URL=http://localhost:42069 pnpm --filter bot preview 0xYourWallet NVDA   # prints every reply and post
E2E_THEN='pnpm --silent --filter bot preview' pnpm --filter indexer e2e        # the same, against the anvil end-to-end data
```

Uses [grammY](https://grammy.dev) 1.46.0, pinned (newer releases were a day old on 2026-11-23).
