import { getArmies, getCurrentWar, getMember, getRecruits } from "@/lib/site/data";
import { page } from "@/lib/site/html";
import { missingProfile, soldierPage } from "@/lib/site/pages";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { address: string } }) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(params.address)) return page(missingProfile("soldier"), { status: 404 });
  const address = params.address.toLowerCase();
  if (address !== params.address) return Response.redirect(new URL(`/soldier/${address}${new URL(req.url).search}`, req.url), 308);
  const [lookup, { armies, available }, recruits, war] = await Promise.all([getMember(address), getArmies(), getRecruits(address), getCurrentWar()]);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  const unavailable = !lookup.available || (lookup.member?.tribeId != null && !available);
  return page(soldierPage({ address, member: lookup.member, armies, recruits, origin, unavailable, war }),
    unavailable ? { headers: { "cache-control": "no-store" } } : {});
}
