import { EnlistFlow } from "@/components/enlist/EnlistFlow";
import { ReferralBanner } from "@/components/ReferralBanner";

export const metadata = {
  title: "Join an army: Ticker Tribes",
  description: "Enlist in a stock army on Base with the Coinbase tokenized stock your wallet already holds: $1 or more.",
};

/** Only a link back into this site's own matchup page is accepted (lib/site/match.ts builds it). */
const safeBack = (v: string | undefined) => (typeof v === "string" && /^\/war\/match\?[A-Za-z0-9=&]{1,80}$/.test(v) ? v : undefined);

/** /account?army=NVDA: the enlist flow for a wallet that holds the stock. Every "Join <TICKER> Army" button lands here. */
export default function Account({ searchParams }: { searchParams: { army?: string; back?: string } }) {
  return <EnlistFlow initialTicker={searchParams.army} banner={<ReferralBanner />} back={safeBack(searchParams.back)} />;
}
