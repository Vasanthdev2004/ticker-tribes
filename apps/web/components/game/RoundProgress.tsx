"use client";

interface RoundProgressProps {
  current: number;
  total: number;
  score: number;
}

export function RoundProgress({ current, total, score }: RoundProgressProps) {
  const percentage = ((current) / total) * 100;

  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm text-gray-400">
        <span>Question {current + 1} of {total}</span>
        <span>Score: {score}</span>
      </div>
      <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-base-blue transition-all duration-300"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
