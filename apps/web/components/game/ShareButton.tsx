"use client";

import { createShareUrl, createScoreCardUrl } from "@/lib/share";

interface ShareButtonProps {
  score: number;
  totalCorrect: number;
  streak: number;
  dayId: number;
}

export function ShareButton({ score, totalCorrect, streak, dayId }: ShareButtonProps) {
  const handleShare = () => {
    const shareUrl = createShareUrl({
      score,
      totalCorrect,
      streak,
      dayId,
      appUrl: window.location.origin,
    });
    window.open(shareUrl, "_blank", "width=600,height=400");
  };

  const scoreCardUrl = createScoreCardUrl({ score, totalCorrect, streak, dayId });

  return (
    <div className="space-y-3">
      <button
        onClick={handleShare}
        className="w-full bg-[#7C65FF] hover:bg-[#6A50E8] text-white font-semibold px-6 py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        Share Score
      </button>
      <img
        src={scoreCardUrl}
        alt="Score card"
        className="w-full rounded-xl border border-gray-800"
        loading="eager"
      />
    </div>
  );
}
