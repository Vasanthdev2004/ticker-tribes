import { EnlistFlow } from "@/components/enlist/EnlistFlow";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ReferralBanner } from "@/components/ReferralBanner";

export const metadata = {
  title: "Join an army: Ticker Tribes",
  description: "Buy $5 of a Coinbase tokenized stock on Base and enlist in its army, or enlist with the stock you already hold.",
};

/** /account?army=NVDA: the buy-and-enlist flow. Every "Join <TICKER> Army" button on the site lands here. */
export default function Account({ searchParams }: { searchParams: { army?: string } }) {
  return (
    <main className="px-4 py-10 sm:py-16">
      <div className="w-full max-w-xl mx-auto space-y-6">
        <ReferralBanner />
        <EnlistFlow initialTicker={searchParams.army} />
        <p className="text-xs text-gray-500 text-center">
          Coinbase tokenized stocks are not available to US persons. Not investment advice.
        </p>
        <details className="rounded-2xl border border-white/10 p-4 text-sm text-gray-300">
          <summary className="cursor-pointer">Notification settings</summary>
          <div className="pt-4">
            <SettingsPanel />
          </div>
        </details>
      </div>
    </main>
  );
}
