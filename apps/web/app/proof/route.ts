import { getCurrentWar, getRegistryArmies, getStats, getWars } from "@/lib/site/data";
import { getDropSummaries } from "@/lib/site/drops-summary";
import { page } from "@/lib/site/html";
import { proofPage } from "@/lib/site/proof";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const [stats, wars, war, drops, armies] = await Promise.all([getStats(), getWars(), getCurrentWar(), getDropSummaries(), getRegistryArmies()]);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  return page(proofPage({ stats, wars, war, now: Math.floor(Date.now() / 1000), origin, drops, armyCount: armies?.length ?? null }));
}
