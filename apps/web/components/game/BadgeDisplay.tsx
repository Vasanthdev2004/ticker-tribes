"use client";

import { useBadges } from "@/hooks/useBadges";

interface BadgeDisplayProps {
  walletAddress?: string;
}

export function BadgeDisplay({ walletAddress }: BadgeDisplayProps) {
  const { badges, isLoading, meta } = useBadges(walletAddress);

  if (isLoading) {
    return <div className="text-center text-gray-500 text-sm py-4">Loading badges...</div>;
  }

  if (badges.length === 0) {
    return <div className="text-center text-gray-500 text-sm py-4">No badges yet. Play to earn your first!</div>;
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {badges.map((badge) => {
        const badgeMeta = meta[badge.badgeType];
        return (
          <div key={badge.id} className="bg-base-gray border border-gray-800 rounded-xl p-4 text-center">
            <div className="text-3xl mb-2">
              {badge.badgeType === "bronze" && "🥉"}
              {badge.badgeType === "silver" && "🥈"}
              {badge.badgeType === "gold" && "🥇"}
              {badge.badgeType === "perfect" && "⭐"}
            </div>
            <p className="font-semibold text-white">{badgeMeta.label}</p>
            <p className="text-xs text-gray-500">{badgeMeta.requirement}</p>
          </div>
        );
      })}
    </div>
  );
}
