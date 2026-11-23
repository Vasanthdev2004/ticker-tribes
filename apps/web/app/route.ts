import { getActivity, getArmies, getCurrentWar, getMembers, rankArmies } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { homePage } from "@/lib/site/home";

export const dynamic = "force-dynamic";

export async function GET() {
  const [{ armies, live }, war] = await Promise.all([getArmies(), getCurrentWar()]);
  const top = rankArmies(armies)[0]!;
  const [leaders, activity] = live ? await Promise.all([getMembers(top.id, "streak", 5), getActivity(top.id, 4)]) : [[], []];
  return page(homePage({ armies, live, war, leaders, activity }));
}
