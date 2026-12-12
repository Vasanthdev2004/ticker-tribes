import { getArmies, getCurrentWar, getSoldiers, getTimeline } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { getDropSummaries } from "@/lib/site/drops-summary";
import { homePage2 } from "@/lib/site/home2";

export const dynamic = "force-dynamic";

export async function GET() {
  const [{ armies, available }, war, soldiers, drops] = await Promise.all([getArmies(), getCurrentWar(), getSoldiers(1), getDropSummaries()]);
  const timeline = war.war ? await getTimeline(war.war.id) : [];
  return page(homePage2({ armies, available, war, timeline, topSoldier: soldiers?.[0]?.account ?? null, drops }));
}
