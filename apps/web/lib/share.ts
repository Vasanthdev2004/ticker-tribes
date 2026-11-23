export function createShareUrl(params: {
  score: number;
  totalCorrect: number;
  streak: number;
  dayId: number;
  appUrl: string;
  /** Referrer wallet address — appended as ?ref=<wallet> so the sharer gets attribution */
  refWallet?: string;
}): string {
  const text = buildShareText(params);
  const encoded = encodeURIComponent(text);
  return `https://warpcast.com/~/compose?text=${encoded}`;
}

export function buildShareText(params: {
  score: number;
  totalCorrect: number;
  streak: number;
  dayId: number;
  /** Referrer wallet address — appended as ?ref=<wallet> to the deep link */
  refWallet?: string;
}): string {
  const { score, totalCorrect, streak, dayId, refWallet } = params;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://whocasted.app";
  const playUrl = refWallet
    ? `${baseUrl}/play?ref=${refWallet}`
    : `${baseUrl}/play`;

  const lines = [
    `WhoCasted? Day ${dayId}`,
    ``,
    `${score} points — ${totalCorrect}/10 correct`,
  ];
  if (streak >= 3) {
    lines.push(`🔥 ${streak} day streak`);
  }
  lines.push(``);
  lines.push(`Can you beat my score?`);
  lines.push(playUrl);
  return lines.join("\n");
}

export function createScoreCardUrl(params: {
  score: number;
  totalCorrect: number;
  streak: number;
  dayId: number;
}): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const searchParams = new URLSearchParams({
    score: params.score.toString(),
    correct: params.totalCorrect.toString(),
    streak: params.streak.toString(),
    day: params.dayId.toString(),
  });
  return `${base}/api/scorecard?${searchParams.toString()}`;
}
