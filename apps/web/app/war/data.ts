import { getActivity, getArmies, getCurrentWar, getTimeline, getWars } from "@/lib/site/data";
import type { WarRoomData } from "@/lib/site/war-room";

/** Everything the War Room shows, for the page and for its 30-second refresh. */
export async function warRoomData(): Promise<WarRoomData> {
  const [war, wars, { armies }, activity] = await Promise.all([getCurrentWar(), getWars(), getArmies(), getActivity(undefined, 14)]);
  const timeline = war.war ? await getTimeline(war.war.id) : [];
  return { war, wars, armies, timeline, activity };
}
