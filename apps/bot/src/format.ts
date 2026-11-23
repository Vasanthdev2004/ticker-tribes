/** Message text for Telegram (HTML parse mode). Pure functions; everything here is tested. */
import type { Activity, Army, CurrentWar, Member, Stats, War } from "./indexer";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function usd(micros: string | bigint): string {
  const cents = BigInt(micros) / 10_000n;
  const dollars = cents / 100n;
  const rest = (cents % 100n).toString().padStart(2, "0");
  return `$${dollars.toLocaleString("en-US")}.${rest}`;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function pct(bps: number | null): string {
  if (bps === null) return "n/a";
  const sign = bps > 0 ? "+" : bps < 0 ? "−" : "";
  return `${sign}${(Math.abs(bps) / 100).toFixed(2)}%`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

export interface Links {
  app: string; // e.g. https://tickertribes.xyz
  basescan?: string; // default https://basescan.org
}

export const armyUrl = (l: Links, ticker: string) => `${l.app}/army/${ticker}`;
export const recruitUrl = (l: Links, wallet: string, ticker?: string) =>
  `${l.app}/${ticker ? `army/${ticker}` : ""}?ref=${wallet}`;
const txUrl = (l: Links, hash: string) => `${l.basescan ?? "https://basescan.org"}/tx/${hash}`;

function utcTime(ts: number): string {
  return `${new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Leaderboard: active holders first (people, not money), then value. */
export function rankArmies(armies: Army[]): Army[] {
  return [...armies].sort(
    (a, b) =>
      b.activeMembers - a.activeMembers ||
      Number(BigInt(b.activeValueUsdMicros) - BigInt(a.activeValueUsdMicros)) ||
      a.id - b.id,
  );
}

export function armiesMessage(armies: Army[], l: Links, highlight?: string): string {
  if (armies.length === 0) return "No armies yet.";
  const lines = rankArmies(armies).map((a, i) => {
    const name = `${a.ticker} Army`;
    const label = a.ticker === highlight ? `<b>${name}</b> ⭐` : name;
    return `${i + 1}. <a href="${armyUrl(l, a.ticker)}">${label}</a> · ${a.activeMembers} active · ${usd(a.activeValueUsdMicros)} held`;
  });
  return [`<b>Armies</b> (active = $1+ held at the daily snapshot)`, ...lines].join("\n");
}

export function armyMessage(a: Army, rank: number, l: Links): string {
  return [
    `<b>${a.ticker} Army</b> · #${rank} of the armies`,
    `${a.activeMembers} active holders · ${a.members} enlisted`,
    `${usd(a.activeValueUsdMicros)} held by active members`,
    a.open ? `Join: ${armyUrl(l, a.ticker)}` : "Closed to new members.",
  ].join("\n");
}

export function memberMessage(m: Member, armies: Army[], l: Links): string {
  const army = armies.find((a) => a.id === m.tribeId);
  if (!army) return `${short(m.account)} is not in an army right now.`;
  return [
    `<b>${army.ticker} Army · Soldier #${m.soldierNumber}</b>`,
    `${m.active ? "Active" : "Inactive (below $1 at the last snapshot)"} · ${usd(m.valueUsdMicros)}`,
    `🔥 ${m.currentStreak}-day hold streak (best ${m.longestStreak})`,
    plural(m.recruitCount, "recruit"),
    `Recruit link: ${recruitUrl(l, m.account, army.ticker)}`,
  ].join("\n");
}

export function warMessage(c: CurrentWar, l: Links, highlight?: string): string {
  const w = c.war;
  const next = c.next ? `Next war starts ${utcTime(c.next.startAt)} (in ${duration(c.next.startAt - c.now)}).` : null;
  if (!w) return ["<b>Weekend War</b>", "No war has started yet.", next].filter(Boolean).join("\n");
  return [warTable(w, l, highlight, c.now), next && w.status === "final" ? next : null].filter(Boolean).join("\n\n");
}

export function warTable(w: War, l: Links, highlight?: string, now?: number): string {
  const head =
    w.status === "final"
      ? `🏆 <b>Weekend War ${w.label}: final</b>`
      : `⚔️ <b>Weekend War ${w.label}: live</b>${now ? ` · ends in ${duration(Math.max(0, w.endAt - now))}` : ""}`;
  const rows = w.armies.map((a) => {
    const name = a.ticker === highlight ? `<b>${a.ticker}</b>` : a.ticker;
    return `${a.rank}. ${name} ${signed(a.score)} pts · holders ${signed(a.gained - a.lost)} · price ${pct(a.priceMoveBps)}`;
  });
  const winner = w.status === "final" ? w.armies.find((a) => a.rank === 1) : undefined;
  return [
    head,
    ...rows,
    winner ? `\n${winner.ticker} Army wins. ${armyUrl(l, winner.ticker)}` : null,
    `<i>Score = net new holders × 100 + weekend price move (capped ±20%) × 10 per 1%.</i>`,
  ]
    .filter((x) => x !== null)
    .join("\n");
}

export function warStartMessage(w: War, l: Links): string {
  return [
    `⚔️ <b>Weekend War ${w.label} has started.</b>`,
    `Wall Street is closed. The war isn't. Until Monday 00:00 UTC, every new holder is +100 for their army.`,
    `Pick your army: ${l.app}`,
  ].join("\n");
}

export function statsMessage(s: Stats): string {
  const rate = s.everEnlisted ? Math.round((s.recruiters / s.everEnlisted) * 100) : 0;
  return [
    `<b>Ticker Tribes stats</b>`,
    `${s.active} active holders · ${s.enlisted} enlisted · ${s.everEnlisted} ever enlisted`,
    `${plural(s.recruited, "recruit")} counted · ${rate}% of soldiers recruited someone`,
    plural(s.defections, "defection"),
  ].join("\n");
}

/** Daily report: leaderboard, the last day's moves, and the war state. */
export function dailyReport(
  armies: Army[],
  activity: Activity[],
  war: CurrentWar,
  sinceTs: number,
  l: Links,
  highlight?: string,
): string {
  const byId = new Map(armies.map((a) => [a.id, a.ticker]));
  const recent = activity.filter((x) => x.timestamp >= sinceTs);
  const joins = recent.filter((x) => x.kind === "enlist").length;
  const defections = recent.filter((x) => x.kind === "defect");
  const moves = defections.slice(0, 3).map((d) => {
    const from = byId.get(d.fromTribeId ?? 0) ?? "?";
    const to = byId.get(d.toTribeId ?? 0) ?? "?";
    return `• <a href="${txUrl(l, d.txHash)}">${short(d.account)}</a> defected ${from} → ${to}`;
  });
  return [
    `📊 <b>Daily war report</b>`,
    armiesMessage(armies, l, highlight),
    `\nLast 24h: ${joins} enlisted · ${plural(defections.length, "defection")}`,
    ...moves,
    war.war?.status === "live" ? `\n${warTable(war.war, l, highlight, war.now)}` : null,
    war.next && war.war?.status !== "live" ? `\nNext Weekend War: ${utcTime(war.next.startAt)}` : null,
  ]
    .filter((x) => x !== null)
    .join("\n");
}
