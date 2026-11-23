import Link from "next/link";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ReferralBanner } from "@/components/ReferralBanner";
import { UnclaimedBadges } from "@/components/game/UnclaimedBadges";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <div className="text-center space-y-8 w-full max-w-md mx-auto">
        <div>
          <h1 className="text-5xl font-bold tracking-tight">
            Ticker <span className="text-base-blue">Tribes</span>
          </h1>
          <p className="mt-4 text-xl text-gray-400 max-w-md mx-auto">
            Pick your stock. Join its army. Prove it onchain.
          </p>
        </div>

        {/* Referral attribution: shown when this user was invited by someone */}
        <ReferralBanner />

        {/* Unclaimed streak badges: renders only when the user has earned but not minted badges */}
        <UnclaimedBadges />

        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            href="/leaderboard"
            className="bg-base-gray hover:bg-gray-700 text-white font-semibold px-8 py-4 rounded-xl text-lg transition-colors"
          >
            Leaderboard
          </Link>
        </div>

        <p className="text-xs text-gray-500">
          Coinbase tokenized stocks are not available to US persons. Not investment advice.
        </p>

        <div className="pt-6 border-t border-gray-800 w-full max-w-md mx-auto">
          <SettingsPanel />
        </div>
      </div>
    </main>
  );
}
