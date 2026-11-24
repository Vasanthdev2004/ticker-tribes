/**
 * The Shareholder Card: what it says and the share links. Everything comes from the indexer by wallet address;
 * nothing on the card can be set from the URL, so a card cannot be forged.
 */
import { nextRank, rankOf } from "@ticker-tribes/shared";

import { COMPANY, type Army, type Member, rankArmies, short, usd, utcDate } from "./data";

export interface SoldierMember extends Member {
  soldierNumber: number;
}

export interface CardModel {
  account: string;
  wallet: string;
  ticker: string;
  company: string;
  soldierNumber: number;
  enlisted: string;
  active: boolean;
  snapshotPending: boolean;
  streak: number;
  longestStreak: number;
  recruits: number;
  holding: string;
  armyRank: number | null;
  armyActive: number;
  /** Soldier rank from the hold streak and counted recruits (packages/shared ranks.ts). */
  rank: string;
  rankLevel: number;
  /** What the next rank still needs, in words; null at General. */
  nextRank: string | null;
  /** The next rank's name and its full requirement, for the progress bars; null at General. */
  nextTarget: { name: string; level: number; streak: number; recruits: number } | null;
}

/** null when the wallet is not in an army right now. */
export function cardModel(m: SoldierMember | null, armies: Army[]): CardModel | null {
  if (!m || m.tribeId === null) return null;
  const army = armies.find((a) => a.id === m.tribeId);
  if (!army) return null;
  const ranked = rankArmies(armies.filter((a) => a.snapshotAt !== null));
  return {
    account: m.account,
    wallet: short(m.account),
    ticker: army.ticker,
    company: COMPANY[army.ticker] ?? army.ticker,
    soldierNumber: m.soldierNumber,
    enlisted: utcDate(m.firstEnlistedAt),
    active: m.active,
    snapshotPending: army.snapshotAt === null || m.enlistedAt > army.snapshotAt,
    streak: m.currentStreak,
    longestStreak: m.longestStreak,
    recruits: m.recruitCount,
    holding: usd(m.valueUsdMicros),
    armyRank: army.snapshotAt === null ? null : ranked.findIndex((a) => a.id === army.id) + 1,
    armyActive: army.activeMembers,
    ...soldierRank(m.active ? m.currentStreak : 0, m.recruitCount),
  };
}

function soldierRank(streak: number, recruits: number) {
  const r = rankOf(streak, recruits);
  const n = nextRank(streak, recruits);
  const needs = n ? [n.days ? `${n.days} more ${n.days === 1 ? "day" : "days"}` : "", n.recruits ? `${n.recruits} more ${n.recruits === 1 ? "recruit" : "recruits"}` : ""].filter(Boolean) : [];
  return {
    rank: r.name,
    rankLevel: r.level,
    nextRank: n ? `${n.rank.name} in ${needs.join(" and ")}` : null,
    nextTarget: n ? { name: n.rank.name, level: n.rank.level, streak: n.rank.streak, recruits: n.rank.recruits } : null,
  };
}

export function streakLine(c: CardModel) {
  if (c.snapshotPending) return "Awaiting daily snapshot";
  return c.active ? `${c.streak}-day hold streak` : "Inactive at the last snapshot";
}

/** The post text. The recruit link carries ?ref= so the sharer gets the recruit. */
export function shareText(c: CardModel): string {
  const lines = [`${c.rank} of the ${c.ticker} Army · Soldier #${c.soldierNumber}`];
  if (c.active && c.streak > 0) lines.push(`${c.streak}-day hold streak`);
  if (c.recruits > 0) lines.push(`${c.recruits} recruit${c.recruits === 1 ? "" : "s"}`);
  lines.push("", "Pick your stock. Join its army.");
  return lines.join("\n");
}

export const recruitUrl = (origin: string, c: CardModel) => `${origin}/army/${c.ticker}?ref=${c.account}`;
export const soldierUrl = (origin: string, account: string) => `${origin}/soldier/${account}`;

/** Compose links. The shared URL is the soldier page with ?ref=, so its preview is the card and joins count. */
export function shareLinks(origin: string, c: CardModel) {
  const url = `${soldierUrl(origin, c.account)}?ref=${c.account}`;
  const text = shareText(c);
  const e = encodeURIComponent;
  return {
    url,
    x: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}`,
    farcaster: `https://farcaster.xyz/~/compose?text=${e(text)}&embeds[]=${e(url)}`,
    telegram: `https://t.me/share/url?url=${e(url)}&text=${e(text)}`,
  };
}
