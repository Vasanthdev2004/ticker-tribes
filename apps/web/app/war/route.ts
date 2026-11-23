import { getCurrentWar, getWars } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { warPage } from "@/lib/site/pages";

export const dynamic = "force-dynamic";

export async function GET() {
  const [war, wars] = await Promise.all([getCurrentWar(), getWars()]);
  return page(warPage({ war, wars }));
}
