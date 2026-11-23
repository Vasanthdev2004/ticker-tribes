/** Command and scheduled-post logic, independent of Telegram so it can be tested. */
import { tokenByTicker } from "@ticker-tribes/shared";

import {
  armiesMessage,
  armyMessage,
  dailyReport,
  esc,
  memberMessage,
  rankArmies,
  recruitUrl,
  statsMessage,
  warMessage,
  warStartMessage,
  warTable,
  type Links,
} from "./format";
import type { Indexer } from "./indexer";
import type { Post } from "./schedule";
import type { Store } from "./store";

export interface Deps {
  indexer: Indexer;
  store: Store;
  links: Links;
}

export interface ChatInfo {
  chatId: string;
  isGroup: boolean;
  /** Sender is a group admin (or the chat is private). */
  isAdmin: boolean;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export const HELP = [
  "<b>Ticker Tribes</b>: tokenized stocks on Base as armies. Hold $1+ of a stock to be in its army.",
  "",
  "/armies — the leaderboard",
  "/army NVDA — one army",
  "/war — the Weekend War score",
  "/me 0x… — your army, streak and recruits",
  "/recruit 0x… — your recruit link",
  "/stats — totals",
  "/adopt NVDA — make this group an army's base (group admins)",
  "/unadopt — drop the adopted army (group admins)",
  "/stop — no more scheduled posts here · /start to turn them back on",
].join("\n");

export async function handleCommand(command: string, args: string, chat: ChatInfo, d: Deps): Promise<string> {
  const arg = args.trim().split(/\s+/)[0] ?? "";
  const adopted = d.store.get().chats[chat.chatId]?.adopted;

  switch (command) {
    case "start":
      await d.store.update((s) => {
        s.chats[chat.chatId] = { ...s.chats[chat.chatId], subscribed: true };
      });
      return `${HELP}\n\nDaily war reports will be posted here.`;
    case "help":
      return HELP;
    case "stop":
      await d.store.update((s) => {
        s.chats[chat.chatId] = { ...s.chats[chat.chatId], subscribed: false };
      });
      return "Scheduled posts are off for this chat. /start turns them back on.";
    case "armies":
      return armiesMessage(await d.indexer.armies(), d.links, adopted);
    case "army": {
      const ticker = (arg || adopted || "").toUpperCase();
      if (!ticker) return "Which army? For example: /army NVDA";
      const ranked = rankArmies(await d.indexer.armies());
      const i = ranked.findIndex((a) => a.ticker === ticker);
      if (i < 0) return `No ${esc(ticker)} Army. Try /armies.`;
      return armyMessage(ranked[i]!, i + 1, d.links);
    }
    case "war":
      return warMessage(await d.indexer.currentWar(), d.links, adopted);
    case "me": {
      if (!ADDRESS.test(arg)) return "Send your wallet address: /me 0x…";
      const [m, armies] = await Promise.all([d.indexer.member(arg), d.indexer.armies()]);
      if (!m) return `${esc(arg)} has not enlisted yet. Pick an army: ${d.links.app}`;
      return memberMessage(m, armies, d.links);
    }
    case "recruit": {
      if (!ADDRESS.test(arg)) return "Send your wallet address: /recruit 0x…";
      return [
        "Your recruit link:",
        recruitUrl(d.links, arg.toLowerCase(), adopted),
        "A recruit counts once they have held $1+ for 24 hours.",
      ].join("\n");
    }
    case "stats":
      return statsMessage(await d.indexer.stats());
    case "adopt": {
      if (!chat.isGroup) return "Add me to a group, then an admin can /adopt an army there.";
      if (!chat.isAdmin) return "Only group admins can adopt an army.";
      const ticker = arg.toUpperCase();
      if (!tokenByTicker(ticker)) return "Which army? For example: /adopt NVDA";
      await d.store.update((s) => {
        s.chats[chat.chatId] = { ...s.chats[chat.chatId], subscribed: true, adopted: ticker };
      });
      return [
        `This group is now a base of the <b>${ticker} Army</b>.`,
        `Reports here will highlight ${ticker}, and /recruit links point to the ${ticker} Army.`,
      ].join("\n");
    }
    case "unadopt": {
      if (!chat.isGroup) return "Only groups adopt armies.";
      if (!chat.isAdmin) return "Only group admins can do that.";
      await d.store.update((s) => {
        const c = s.chats[chat.chatId];
        if (c) delete c.adopted;
      });
      return "This group no longer has an adopted army.";
    }
    default:
      return "";
  }
}

/** Text of a scheduled post for one chat (adopted army highlighted). null: nothing worth posting. */
export async function postText(post: Post, adopted: string | undefined, d: Deps, cache = new Map<string, unknown>()) {
  const once = async <T>(key: string, f: () => Promise<T>): Promise<T> => {
    if (!cache.has(key)) cache.set(key, await f());
    return cache.get(key) as T;
  };
  const war = await once("war", () => d.indexer.currentWar());
  switch (post.kind) {
    case "daily": {
      const [armies, activity] = await Promise.all([
        once("armies", () => d.indexer.armies()),
        once("activity", () => d.indexer.activity(200)),
      ]);
      if (armies.length === 0) return null;
      return dailyReport(armies, activity, war, post.since, d.links, adopted);
    }
    case "war-start":
      return war.war ? warStartMessage(war.war, d.links) : null;
    case "war-live":
    case "war-final":
      return war.war ? warTable(war.war, d.links, adopted, war.now) : null;
  }
}
