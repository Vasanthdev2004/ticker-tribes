import { tokenByTicker } from "@ticker-tribes/shared";

import { getActivity, getArmies, getCurrentWar, getGenerals, getMembers } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { armyPage } from "@/lib/site/pages";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { ticker: string } }) {
  const token = tokenByTicker(params.ticker.toUpperCase());
  if (!token) return new Response("No such army", { status: 404 });
  if (params.ticker !== token.ticker) return Response.redirect(new URL(`/army/${token.ticker}`, _req.url), 308);
  const [{ armies }, war] = await Promise.all([getArmies(), getCurrentWar()]);
  const army = armies.find((a) => a.ticker === token.ticker)!;
  const [leaders, generals, activity] = await Promise.all([getMembers(army.id, "streak", 10), getGenerals(army.id), getActivity(army.id, 12)]);
  return page(armyPage({ token, armies, leaders, generals, activity, war }));
}
