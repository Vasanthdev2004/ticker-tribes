import { getActivity, getArmies, getStats } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { statsPage } from "@/lib/site/pages";

export const dynamic = "force-dynamic";

export async function GET() {
  const [stats, { armies, available }, activity] = await Promise.all([getStats(), getArmies(), getActivity(undefined, 20)]);
  return page(statsPage({ stats, armies, available, activity, now: Math.floor(Date.now() / 1000) }));
}
