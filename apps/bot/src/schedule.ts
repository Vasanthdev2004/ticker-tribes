/**
 * Which scheduled posts are due. Each post has a key; a key is posted once, so restarts and repeated checks are
 * safe. Times are UTC.
 *
 * - daily report: every day from 14:30 UTC (20:00 IST)
 * - war start: once the indexer has the war baseline (it takes it at the first tick after Fri 21:00 UTC)
 * - live war scores: Saturday and Sunday from 14:30 UTC
 * - final war report: once the indexer marks the war final (first tick after Mon 00:00 UTC)
 */
import type { CurrentWar } from "./indexer";

export const DAILY_AT = 14 * 3600 + 30 * 60;

export type Post =
  | { key: string; kind: "daily"; since: number }
  | { key: string; kind: "war-start" }
  | { key: string; kind: "war-live" }
  | { key: string; kind: "war-final" };

const dayStart = (ts: number) => Math.floor(ts / 86_400) * 86_400;
const date = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);

export function duePosts(now: number, war: CurrentWar, posted: ReadonlySet<string>): Post[] {
  const out: Post[] = [];
  const today = dayStart(now);
  const w = war.war;

  if (w && w.status === "final") {
    const key = `war-final:${w.id}`;
    // Only announce a result that is fresh: not one that finished more than a day before the bot first saw it.
    if (!posted.has(key) && now - w.endAt < 86_400) out.push({ key, kind: "war-final" });
  }
  const weekday = new Date(now * 1000).getUTCDay(); // 6 = Saturday, 0 = Sunday
  // On Saturday and Sunday of a running war, the live score post replaces the daily report.
  const warDay = !!w && w.status === "live" && (weekday === 6 || weekday === 0);
  if (w && w.status === "live") {
    const start = `war-start:${w.id}`;
    if (!posted.has(start)) out.push({ key: start, kind: "war-start" });
    const live = `war-live:${w.id}:${date(now)}`;
    if (warDay && now >= today + DAILY_AT && !posted.has(live)) out.push({ key: live, kind: "war-live" });
  }
  const daily = `daily:${date(now)}`;
  if (!warDay && now >= today + DAILY_AT && !posted.has(daily)) {
    out.push({ key: daily, kind: "daily", since: now - 86_400 });
  }
  return out;
}
