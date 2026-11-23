/**
 * Ticker Tribes Telegram bot.
 *
 * Environment:
 *   BOT_TOKEN        from @BotFather (never commit it)
 *   INDEXER_URL      indexer API, e.g. http://localhost:42069
 *   APP_URL          public app URL used in links
 *   BOT_STATE_FILE   JSON state file (default ./data/bot-state.json); keep it on a persistent disk
 *   REPORT_CHAT_ID   optional channel or group that always gets scheduled posts (e.g. @tickertribes)
 */
import { Bot, GrammyError } from "grammy";

import { type ChatInfo, type Deps, handleCommand, postText } from "./commands";
import { httpIndexer } from "./indexer";
import { duePosts } from "./schedule";
import { fileStore } from "./store";

const env = (name: string, fallback?: string) => {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`${name} is not set (see apps/bot/.env.example)`);
  return v;
};

const bot = new Bot(env("BOT_TOKEN"));
const deps: Deps = {
  indexer: httpIndexer(env("INDEXER_URL")),
  store: await fileStore(env("BOT_STATE_FILE", "./data/bot-state.json")),
  links: { app: env("APP_URL").replace(/\/$/, "") },
};
const reportChat = process.env.REPORT_CHAT_ID;

const COMMANDS = ["start", "help", "stop", "armies", "army", "war", "me", "recruit", "stats", "adopt", "unadopt"];

bot.command(COMMANDS, async (ctx) => {
  const chat = ctx.chat;
  const command = ctx.message?.text?.split(/[\s@]/)[0]?.slice(1).toLowerCase() ?? "";
  const isGroup = chat.type === "group" || chat.type === "supergroup";
  try {
    // Only adopt / unadopt need the admin check; it costs a Telegram API call.
    let isAdmin = !isGroup;
    if (isGroup && ctx.from && (command === "adopt" || command === "unadopt")) {
      const member = await ctx.getChatMember(ctx.from.id);
      isAdmin = member.status === "creator" || member.status === "administrator";
    }
    const info: ChatInfo = { chatId: String(chat.id), isGroup, isAdmin };
    const text = await handleCommand(command, String(ctx.match ?? ""), info, deps);
    if (text) await ctx.reply(text, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  } catch (e) {
    console.error(`/${command} failed:`, e);
    await ctx.reply("The army records are not reachable right now. Try again in a minute.");
  }
});

// Track groups the bot is added to or removed from.
bot.on("my_chat_member", async (ctx) => {
  const status = ctx.myChatMember.new_chat_member.status;
  const subscribed = status === "member" || status === "administrator";
  await deps.store.update((s) => {
    s.chats[String(ctx.chat.id)] = { ...s.chats[String(ctx.chat.id)], subscribed };
  });
});

async function runSchedule() {
  const war = await deps.indexer.currentWar();
  const now = Math.floor(Date.now() / 1000);
  const due = duePosts(now, war, new Set(deps.store.get().posted));
  for (const post of due) {
    const targets = Object.entries(deps.store.get().chats)
      .filter(([, c]) => c.subscribed)
      .map(([id, c]) => ({ id, adopted: c.adopted }));
    if (reportChat && !targets.some((t) => t.id === reportChat)) targets.push({ id: reportChat, adopted: undefined });
    const cache = new Map<string, unknown>();
    for (const t of targets) {
      const text = await postText(post, t.adopted, deps, cache);
      if (!text) continue;
      try {
        await bot.api.sendMessage(t.id, text, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
      } catch (e) {
        // 403: the bot was blocked or removed. Stop posting there.
        if (e instanceof GrammyError && e.error_code === 403) {
          await deps.store.update((s) => {
            const c = s.chats[t.id];
            if (c) c.subscribed = false;
          });
        } else console.error(`post ${post.key} to ${t.id} failed:`, e);
      }
      await new Promise((r) => setTimeout(r, 50)); // stay well under Telegram's 30 messages/second
    }
    await deps.store.update((s) => {
      s.posted.push(post.key);
    });
    console.log(`posted ${post.key} to ${targets.length} chats`);
  }
}

let running = false;
setInterval(() => {
  if (running) return;
  running = true;
  runSchedule()
    .catch((e) => console.error("schedule failed:", e))
    .finally(() => {
      running = false;
    });
}, 60_000);

await bot.api.setMyCommands([
  { command: "armies", description: "The army leaderboard" },
  { command: "army", description: "One army, e.g. /army NVDA" },
  { command: "war", description: "Weekend War score" },
  { command: "me", description: "Your army, streak and recruits: /me 0x…" },
  { command: "recruit", description: "Your recruit link: /recruit 0x…" },
  { command: "stats", description: "Totals" },
  { command: "adopt", description: "Adopt an army for this group (admins)" },
  { command: "help", description: "How it works" },
]);
console.log("bot running");
await bot.start({ allowed_updates: ["message", "my_chat_member"] });
