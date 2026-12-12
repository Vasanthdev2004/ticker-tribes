import { getArmies, getSoldiers } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { ranksPage } from "@/lib/site/ranks";

export const dynamic = "force-dynamic";

export async function GET() {
  const [soldiers, { armies }] = await Promise.all([getSoldiers(200), getArmies()]);
  return page(ranksPage({ soldiers, armies }));
}
