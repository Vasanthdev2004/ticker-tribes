import { headers } from "next/headers";

import { EnlistFlow } from "@/components/enlist/EnlistFlow";
import { ReferralBanner } from "@/components/ReferralBanner";

export const metadata = {
  title: "Join an army: Ticker Tribes",
  description: "Enlist in a stock army on Base with $1 or more of its Coinbase tokenized stock in your own wallet.",
};

/** Only a link back into this site's own matchup page is accepted (lib/site/match.ts builds it). */
const safeBack = (v: string | undefined) => (typeof v === "string" && /^\/war\/match\?[A-Za-z0-9=&]{1,80}$/.test(v) ? v : undefined);

/** The United States and its territories, by the country code the host puts on each request. */
const NO_BUY = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);

/**
 * /account?army=NVDA: the join flow. Every "Join <TICKER> Army" button lands here.
 * Coinbase tokenized stocks are not offered to US persons, so a request from the United States gets no buy option:
 * the page then only enlists a wallet that already holds the stock. Other visitors still confirm they are not a US
 * person before any step. Without a country header (local development) buying follows the build setting.
 */
export default function Account({ searchParams }: { searchParams: { army?: string; back?: string } }) {
  const country = headers().get("x-vercel-ip-country")?.toUpperCase();
  return <EnlistFlow initialTicker={searchParams.army} banner={<ReferralBanner />} back={safeBack(searchParams.back)} allowBuy={!country || !NO_BUY.has(country)} />;
}
