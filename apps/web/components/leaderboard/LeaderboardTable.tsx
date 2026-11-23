"use client";

interface LeaderboardEntry {
  rank: number;
  walletAddress: string;
  username: string;
  displayName: string;
  score?: number;
  totalCorrect?: number;
  totalPlayed?: number;
  currentStreak?: number;
}

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  type: "today" | "alltime";
  currentWallet?: string;
}

export function LeaderboardTable({
  entries,
  type,
  currentWallet,
}: LeaderboardTableProps) {
  return (
    <div className="space-y-2">
      {entries.map((entry) => {
        const isCurrentUser =
          currentWallet &&
          entry.walletAddress.toLowerCase() === currentWallet.toLowerCase();

        return (
          <div
            key={entry.walletAddress}
            className={`flex items-center gap-4 px-4 py-3 rounded-xl transition-colors ${
              isCurrentUser
                ? "bg-base-blue/10 border border-base-blue/30"
                : "bg-base-gray hover:bg-gray-700"
            }`}
          >
            <span className="w-8 text-center font-mono text-gray-500">
              {entry.rank <= 3
                ? ["🥇", "🥈", "🥉"][entry.rank - 1]
                : entry.rank}
            </span>

            <div className="w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center text-sm font-bold">
              {entry.username.charAt(0).toUpperCase()}
            </div>

            <div className="flex-1 min-w-0">
              <p className="font-medium text-white truncate">
                {entry.displayName}
              </p>
              <p className="text-sm text-gray-500">@{entry.username}</p>
            </div>

            <div className="text-right">
              {type === "today" ? (
                <p className="text-lg font-bold text-white">{entry.score}</p>
              ) : (
                <div>
                  <p className="text-sm font-bold text-white">
                    {entry.totalCorrect} correct
                  </p>
                  <p className="text-xs text-gray-500">
                    {entry.totalPlayed} rounds
                  </p>
                </div>
              )}
            </div>

            {entry.currentStreak !== undefined && entry.currentStreak > 0 && (
              <span className="text-orange-400 text-sm">
                🔥{entry.currentStreak}
              </span>
            )}
          </div>
        );
      })}

      {entries.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          No entries yet today. Be the first to play!
        </div>
      )}
    </div>
  );
}
