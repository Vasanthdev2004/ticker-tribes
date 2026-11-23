"use client";

import { useState } from "react";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { LeaderboardTable } from "@/components/leaderboard/LeaderboardTable";
import { useAuth } from "@/hooks/useAuth";

type ScopeType = "global" | "friends";
type TimeType = "today" | "alltime";

export default function LeaderboardPage() {
  const [type, setType] = useState<TimeType>("today");
  const [scope, setScope] = useState<ScopeType>("global");
  const { entries, isLoading, error, isEmpty, emptyReason } = useLeaderboard({
    type,
    scope,
  });
  const { user, isAuthenticated } = useAuth();

  return (
    <div className="max-w-2xl mx-auto p-4 space-y-6">
      <h1 className="text-3xl font-bold text-center">Leaderboard</h1>

      {/* Scope tabs: Global / Friends */}
      <div className="flex gap-2 justify-center">
        <button
          onClick={() => setScope("global")}
          className={`px-5 py-2 rounded-lg font-medium transition-colors ${
            scope === "global"
              ? "bg-base-blue text-on-accent"
              : "bg-base-gray text-gray-400 hover:text-white"
          }`}
        >
          Global
        </button>
        <button
          onClick={() => setScope("friends")}
          disabled={!isAuthenticated}
          title={
            !isAuthenticated ? "Sign in to see friend rankings" : undefined
          }
          className={`px-5 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 ${
            scope === "friends"
              ? "bg-base-blue text-on-accent"
              : "bg-base-gray text-gray-400 hover:text-white"
          }`}
        >
          Friends
        </button>
      </div>

      {/* Time tabs: Today / All Time */}
      <div className="flex gap-2 justify-center">
        <button
          onClick={() => setType("today")}
          className={`px-6 py-2 rounded-lg font-medium transition-colors ${
            type === "today"
              ? "bg-base-blue text-on-accent"
              : "bg-base-gray text-gray-400 hover:text-white"
          }`}
        >
          Today
        </button>
        <button
          onClick={() => setType("alltime")}
          className={`px-6 py-2 rounded-lg font-medium transition-colors ${
            type === "alltime"
              ? "bg-base-blue text-on-accent"
              : "bg-base-gray text-gray-400 hover:text-white"
          }`}
        >
          All Time
        </button>
      </div>

      {isLoading && (
        <div className="text-center py-12 text-gray-400">Loading...</div>
      )}

      {error && (
        <div className="text-center py-12 text-red-400">{error}</div>
      )}

      {!isLoading && !error && isEmpty && (
        <div className="text-center py-12 text-gray-500 space-y-2">
          {emptyReason === "no_follows" ||
          emptyReason === "no_friends_with_accounts" ? (
            <>
              <p className="text-lg">No friends to show yet.</p>
              <p className="text-sm">
                Follow people on Farcaster to see friend rankings here.
              </p>
            </>
          ) : (
            <p>No entries yet. Be the first to play!</p>
          )}
        </div>
      )}

      {!isLoading && !error && !isEmpty && (
        <LeaderboardTable
          entries={entries}
          type={type}
          currentWallet={user?.walletAddress}
        />
      )}
    </div>
  );
}
