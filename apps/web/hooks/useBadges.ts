"use client";

import { useState, useEffect, useCallback } from "react";

interface Badge {
  id: string;
  badgeType: "bronze" | "silver" | "gold" | "perfect";
  tokenId: number | null;
  mintedAt: string;
}

const BADGE_META = {
  bronze: { label: "Bronze", requirement: "3-day streak", color: "#CD7F32" },
  silver: { label: "Silver", requirement: "7-day streak", color: "#C0C0C0" },
  gold: { label: "Gold", requirement: "30-day streak", color: "#FFD700" },
  perfect: { label: "Perfect", requirement: "10/10 score", color: "#00D4FF" },
} as const;

export function useBadges(walletAddress?: string) {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchBadges = useCallback(async () => {
    if (!walletAddress) {
      setIsLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/badges?wallet=${walletAddress}`);
      const data = await res.json();
      setBadges(data.badges || []);
    } catch {
      setBadges([]);
    } finally {
      setIsLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    fetchBadges();
  }, [fetchBadges]);

  return { badges, isLoading, meta: BADGE_META, refetch: fetchBadges };
}
