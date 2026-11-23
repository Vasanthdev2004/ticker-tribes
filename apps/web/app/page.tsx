import Link from "next/link";
import { ClaimWinnings } from "@/components/game/ClaimWinnings";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ReferralBanner } from "@/components/ReferralBanner";
import { UnclaimedBadges } from "@/components/game/UnclaimedBadges";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <div className="text-center space-y-8 w-full max-w-md mx-auto">
        <div>
          <h1 className="text-6xl font-bold tracking-tight">
            Who<span className="text-base-blue">Casted</span>?
          </h1>
          <p className="mt-4 text-xl text-gray-400 max-w-md mx-auto">
            Guess which friend wrote each cast. 10 rounds. Daily bragging
            rights.
          </p>
        </div>

        {/* Referral attribution — shown when this user was invited by someone */}
        <ReferralBanner />

        {/* Claim winnings banner — renders only when connected wallet has unclaimed winnings */}
        <ClaimWinnings />

        {/* Unclaimed streak badges — renders only when user has earned but not minted badges */}
        <UnclaimedBadges />

        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            href="/play"
            className="bg-base-blue hover:bg-blue-700 text-white font-semibold px-8 py-4 rounded-xl text-lg transition-colors"
          >
            Play Today
          </Link>
          <Link
            href="/leaderboard"
            className="bg-base-gray hover:bg-gray-700 text-white font-semibold px-8 py-4 rounded-xl text-lg transition-colors"
          >
            Leaderboard
          </Link>
        </div>

        <div className="pt-8 grid grid-cols-3 gap-6 max-w-md mx-auto text-center">
          <div>
            <p className="text-2xl font-bold text-white">10</p>
            <p className="text-sm text-gray-500">Casts per round</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-white">1 USDC</p>
            <p className="text-sm text-gray-500">Daily entry</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-base-blue">∞</p>
            <p className="text-sm text-gray-500">Bragging rights</p>
          </div>
        </div>

        <div className="pt-6 border-t border-gray-800 w-full max-w-md mx-auto">
          <SettingsPanel />
        </div>
      </div>
    </main>
  );
}
