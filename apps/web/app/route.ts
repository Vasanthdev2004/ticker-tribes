import { getArmies, getCurrentWar, getTimeline } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { homePage } from "@/lib/site/home";

export const dynamic = "force-dynamic";

export async function GET() {
  const [{ armies, available }, war] = await Promise.all([getArmies(), getCurrentWar()]);
  const timeline = war.war ? await getTimeline(war.war.id) : [];
  return page(homePage({ armies, available, war, timeline }));
}
