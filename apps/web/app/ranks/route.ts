import { getSoldiers } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { ranksPage } from "@/lib/site/ranks";

export const dynamic = "force-dynamic";

export async function GET() {
  return page(ranksPage({ soldiers: await getSoldiers(200) }));
}
