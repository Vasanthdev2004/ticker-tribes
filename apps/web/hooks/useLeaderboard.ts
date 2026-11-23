"use client";

import { useState, useEffect, useCallback } from "react";

interface UseLeaderboardOptions {
  type: "today" | "alltime";
  scope?: "global" | "friends";
  limit?: number;
}

export function useLeaderboard({
  type,
  scope = "global",
  limit = 100,
}: UseLeaderboardOptions) {
  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isEmpty, setIsEmpty] = useState(false);
  const [emptyReason, setEmptyReason] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setIsEmpty(false);
    setEmptyReason(null);

    try {
      const res = await fetch(
        `/api/leaderboard?type=${type}&scope=${scope}&limit=${limit}`
      );
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch leaderboard");
      }

      if (data.empty) {
        setIsEmpty(true);
        setEmptyReason(data.emptyReason ?? null);
        setEntries([]);
      } else {
        setEntries(data.leaders);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [type, scope, limit]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  return {
    entries,
    isLoading,
    error,
    isEmpty,
    emptyReason,
    refetch: fetchLeaderboard,
  };
}
