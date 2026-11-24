import { EnlistFlow } from "@/components/enlist/EnlistFlow";
import { ReferralBanner } from "@/components/ReferralBanner";

export const metadata = {
  title: "Join an army: Ticker Tribes",
  description: "Buy $5 of a Coinbase tokenized stock on Base and enlist in its army, or enlist with the stock you already hold.",
};

/** /account?army=NVDA: the buy-and-enlist flow. Every "Join <TICKER> Army" button on the site lands here. */
export default function Account({ searchParams }: { searchParams: { army?: string } }) {
  return <EnlistFlow initialTicker={searchParams.army} banner={<ReferralBanner />} />;
}
