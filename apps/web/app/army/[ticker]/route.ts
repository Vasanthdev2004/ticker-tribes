import { tokenByTicker } from "@ticker-tribes/shared";

import { getActivity, getArmies, getCurrentWar, getGenerals, getMembers } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { armyPage } from "@/lib/site/pages";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { ticker: string } }) {
  const token = tokenByTicker(params.ticker.toUpperCase());
  if (!token) return new Response("No such army", { status: 404 });
  if (params.ticker !== token.ticker) {
    const url = new URL(req.url);
    url.pathname = `/army/${token.ticker}`;
    return Response.redirect(url, 308);
  }
  const [{ armies, available }, war] = await Promise.all([getArmies(), getCurrentWar()]);
  const army = armies.find((a) => a.ticker === token.ticker)!;
  const [leaders, generals, activity] = await Promise.all([getMembers(army.id, "streak", 10), getGenerals(army.id), getActivity(army.id, 12)]);
  const ref = new URL(req.url).searchParams.get("ref");
  const referrer = ref && /^0x[\da-f]{40}$/i.test(ref) ? ref : null;
  return page(armyPage({ token, armies, available, leaders, generals, activity, war, referrer }));
}
