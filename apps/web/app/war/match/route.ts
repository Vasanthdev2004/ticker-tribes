import { directoryLink } from "../../../components/enlist/army";
import { getArmies, getCurrentWar, getWar, nextWarWindow } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { type MatchState, matchPage, matchPair, matchPath } from "@/lib/site/match";

export const dynamic = "force-dynamic";

/**
 * /war/match?war=<war id>&a=NVDA&b=TSLA: two armies of one Weekend War, side by side (lib/site/match.ts).
 * Without a war id the link is sent on to the weekend that is running, or else the next one, so a copied link
 * always names its own weekend.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? url.origin).replace(/\/$/, "");
  const now = Math.floor(Date.now() / 1000);
  const upcoming = nextWarWindow(now);
  const ref = q.get("ref");
  const referrer = ref && /^0x[0-9a-f]{40}$/i.test(ref) ? ref.toLowerCase() : null;

  const given = q.get("a") !== null || q.get("b") !== null;
  const pair = matchPair(q.get("a"), q.get("b")) ?? (given ? null : (["NVDA", "TSLA"] as [string, string]));
  const warParam = q.get("war");
  const warId = warParam && /^\d{1,12}$/.test(warParam) ? Number(warParam) : null;

  if (pair && warId === null) {
    const current = await getCurrentWar();
    const id = current.war?.status === "live" ? current.war.id : upcoming.id;
    // Resolve the weekend on this site. Only shared links and embeds use the configured public origin.
    return Response.redirect(new URL(`${matchPath(id, pair[0], pair[1])}${referrer ? `&ref=${referrer}` : ""}`, url), 307);
  }

  const [{ armies, available }, lookup] = await Promise.all([getArmies(), pair && warId !== null ? getWar(warId) : Promise.resolve(null)]);
  const missing = pair?.find((ticker) => !armies.some((army) => army.ticker === ticker));
  if (missing) return Response.redirect(new URL(directoryLink(missing, referrer), url), 307);
  let state: MatchState = { kind: "unknown" };
  if (pair && warId !== null && lookup) {
    if (lookup.war) state = { kind: "scored", war: lookup.war };
    else if (!lookup.available) state = { kind: "unavailable", window: warId === upcoming.id ? upcoming : null };
    else if (warId === upcoming.id) state = now < upcoming.startAt ? { kind: "upcoming", window: upcoming } : { kind: "baseline", window: upcoming };
  }
  const [a, b] = pair ?? ["NVDA", "TSLA"];
  const body = matchPage({ warId: warId ?? upcoming.id, a, b, state, armies, armiesAvailable: available, now, origin, referrer });
  if (state.kind === "unknown") return page(body, { status: 404, headers: { "cache-control": "no-store" } });
  return page(body, state.kind === "scored" && state.war.status === "final" ? {} : { headers: { "cache-control": "no-store" } });
}
