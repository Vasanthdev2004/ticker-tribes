"use client";

interface StreakTrackerProps {
  currentStreak: number;
  longestStreak: number;
}

export function StreakTracker({ currentStreak, longestStreak }: StreakTrackerProps) {
  return (
    <div className="flex items-center justify-center gap-6 py-3">
      <div className="text-center">
        <div className="flex items-center gap-1.5">
          <span className="text-2xl">🔥</span>
          <span className="text-2xl font-bold text-orange-400">{currentStreak}</span>
        </div>
        <p className="text-xs text-gray-500 mt-1">Current streak</p>
      </div>
      {longestStreak > currentStreak && (
        <div className="text-center border-l border-gray-800 pl-6">
          <div className="flex items-center gap-1.5">
            <span className="text-lg">🏆</span>
            <span className="text-lg font-bold text-gray-400">{longestStreak}</span>
          </div>
          <p className="text-xs text-gray-500 mt-1">Best streak</p>
        </div>
      )}
    </div>
  );
}
