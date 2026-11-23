"use client";

import { useAccount } from "wagmi";
import { useEffect, useState } from "react";
import { useBadges } from "@/hooks/useBadges";
import { BadgeMint } from "@/components/game/BadgeMint";

interface EligibleLevel {
  level: 1 | 2 | 3 | 4;
  label: string;
  requirement: string;
}

/**
 * UnclaimedBadges
 *
 * Shown on the home page for authenticated users. Fetches the user's current
 * streak from /api/user/me, compares it against already-minted badges, and
 * renders a <BadgeMint> button for each eligible-but-unminted badge.
 *
 * Renders nothing when:
 *  - wallet is not connected
 *  - user has no unclaimed badges
 *  - data is still loading
 */
export function UnclaimedBadges() {
  const { address, isConnected } = useAccount();
  const { badges: mintedBadges, isLoading: badgesLoading, refetch } = useBadges(address);

  const [currentStreak, setCurrentStreak] = useState<number | null>(null);
  const [userLoading, setUserLoading] = useState(false);

  useEffect(() => {
    if (!isConnected || !address) return;

    setUserLoading(true);
    fetch("/api/user/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.currentStreak != null) {
          setCurrentStreak(data.currentStreak);
        }
      })
      .catch(() => {})
      .finally(() => setUserLoading(false));
  }, [isConnected, address]);

  if (!isConnected || badgesLoading || userLoading || currentStreak === null) {
    return null;
  }

  const mintedTypes = new Set(mintedBadges.map((b) => b.badgeType));

  const eligible: EligibleLevel[] = [];
  if (currentStreak >= 30 && !mintedTypes.has("gold")) {
    eligible.push({ level: 3, label: "Gold", requirement: "30-day streak" });
  }
  if (currentStreak >= 7 && !mintedTypes.has("silver")) {
    eligible.push({ level: 2, label: "Silver", requirement: "7-day streak" });
  }
  if (currentStreak >= 3 && !mintedTypes.has("bronze")) {
    eligible.push({ level: 1, label: "Bronze", requirement: "3-day streak" });
  }
  // Note: the "perfect" badge can only be claimed right after a 10/10 round,
  // so it is only surfaced on the play page results screen, not here.

  if (eligible.length === 0) return null;

  return (
    <div className="w-full max-w-md mx-auto bg-yellow-900/20 border border-yellow-700 rounded-xl p-4 space-y-3">
      <p className="text-yellow-300 font-semibold text-center text-sm">
        You have unclaimed {eligible.length === 1 ? "badge" : "badges"} — claim now!
      </p>
      {eligible.map(({ level, requirement }) => (
        <div key={level} className="space-y-1">
          <p className="text-xs text-gray-400 text-center">{requirement}</p>
          <BadgeMint level={level} onSuccess={refetch} />
        </div>
      ))}
    </div>
  );
}
