"use client";

import { useAuth } from "@/hooks/useAuth";
import { useRound } from "@/hooks/useRound";
import { usePayment } from "@/hooks/usePayment";
import { useBadges } from "@/hooks/useBadges";
import { RoundCard } from "@/components/game/RoundCard";
import { RoundProgress } from "@/components/game/RoundProgress";
import { PaymentButton } from "@/components/game/PaymentButton";
import { useState, useCallback } from "react";
import { ShareButton } from "@/components/game/ShareButton";
import { StreakTracker } from "@/components/game/StreakTracker";
import { AttestButton } from "@/components/ui/AttestButton";
import { BadgeMint } from "@/components/game/BadgeMint";

export default function PlayPage() {
  const { isAuthenticated, isLoading: authLoading, signIn, user } = useAuth();
  const {
    roundId,
    roundType,
    questions,
    currentIndex,
    score,
    streak,
    answers,
    isLoading,
    isComplete,
    results,
    error,
    generateRound,
    submitAnswer,
    nextQuestion,
    submitRound,
  } = useRound();

  const {
    status: paymentStatus,
    error: paymentError,
    requestPayment,
    executePayment,
    reset: resetPayment,
  } = usePayment();

  const { badges: mintedBadges, refetch: refetchBadges } = useBadges(
    user?.walletAddress
  );

  const [selectedFid, setSelectedFid] = useState<number | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  const currentQuestion = questions[currentIndex];
  const isAnswered = answers[currentIndex] !== undefined;
  const isLastQuestion = currentIndex >= questions.length - 1;

  const handleSelect = useCallback(
    (fid: number) => {
      if (isRevealed) return;
      setSelectedFid(fid);
      submitAnswer(fid);
      setIsRevealed(true);
    },
    [isRevealed, submitAnswer]
  );

  const handleNext = useCallback(() => {
    if (isLastQuestion) {
      submitRound();
    } else {
      setSelectedFid(null);
      setIsRevealed(false);
      nextQuestion();
    }
  }, [isLastQuestion, submitRound, nextQuestion]);

  // Auth gate
  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <h2 className="text-2xl font-bold">Sign in to play</h2>
        <p className="text-gray-400">
          Connect your wallet and sign in with Ethereum
        </p>
        <button
          onClick={signIn}
          className="bg-base-blue hover:bg-blue-700 text-white font-semibold px-8 py-3 rounded-xl transition-colors"
        >
          Sign In
        </button>
      </div>
    );
  }

  // Pre-game
  if (!roundId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6">
        <h2 className="text-3xl font-bold">
          Day {Math.floor(Date.now() / 86400000) - 20088}
        </h2>
        <p className="text-gray-400">10 casts from your Farcaster follows</p>
        <PaymentButton
          status={paymentStatus}
          error={paymentError}
          onPay={async () => {
            const paymentReq = await requestPayment();
            if (paymentReq) {
              const result = await executePayment(paymentReq, "");
              if (result?.verified) {
                generateRound();
              }
            }
          }}
          onRetry={() => {
            resetPayment();
          }}
        />
        {error && (
          <p className="text-red-400 text-sm max-w-md text-center">{error}</p>
        )}
      </div>
    );
  }

  // Results screen
  if (isComplete && results) {
    const totalCorrect = results.filter((r: any) => r.isCorrect).length;
    const isPerfect = totalCorrect === 10;
    // streak from useRound is the updated streak returned by the submit API
    const newStreak = streak;
    const mintedTypes = new Set(mintedBadges.map((b) => b.badgeType));

    // Determine which badge levels this round just unlocked (and haven't been minted)
    const eligibleLevels: { level: 1 | 2 | 3 | 4; label: string }[] = [];
    if (isPerfect && !mintedTypes.has("perfect")) {
      eligibleLevels.push({ level: 4, label: "Perfect" });
    }
    if (newStreak >= 30 && !mintedTypes.has("gold")) {
      eligibleLevels.push({ level: 3, label: "Gold" });
    }
    if (newStreak >= 7 && !mintedTypes.has("silver")) {
      eligibleLevels.push({ level: 2, label: "Silver" });
    }
    if (newStreak >= 3 && !mintedTypes.has("bronze")) {
      eligibleLevels.push({ level: 1, label: "Bronze" });
    }

    return (
      <div className="max-w-lg mx-auto p-4 space-y-6">
        <div className="text-center space-y-4">
          <h2 className="text-4xl font-bold">{score} points</h2>
          <p className="text-xl text-gray-400">
            {totalCorrect}/10 correct
          </p>
          {user && (
            <StreakTracker
              currentStreak={newStreak}
              longestStreak={0}
            />
          )}
        </div>

        <div className="space-y-3">
          {results.map((result: any, i: number) => {
            const question = questions[result.questionIndex];
            const correctOption = question.options.find(
              (o) => o.fid === result.correctFid
            );
            return (
              <div
                key={i}
                className={`flex items-center gap-3 p-3 rounded-lg ${
                  result.isCorrect
                    ? "bg-green-900/30 border border-green-800"
                    : "bg-red-900/30 border border-red-800"
                }`}
              >
                <span className="text-lg">
                  {result.isCorrect ? "✓" : "✗"}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-300 truncate">
                    "{question.castText.slice(0, 60)}..."
                  </p>
                  {!result.isCorrect && correctOption && (
                    <p className="text-xs text-gray-500">
                      It was @{correctOption.username}
                    </p>
                  )}
                </div>
                <span className="text-sm font-mono text-gray-400">
                  +{result.points}
                </span>
              </div>
            );
          })}
        </div>

        {eligibleLevels.length > 0 && (
          <div className="bg-yellow-900/20 border border-yellow-700 rounded-xl p-4 space-y-3">
            <p className="text-yellow-300 font-semibold text-center text-sm">
              You earned {eligibleLevels.length === 1 ? "a badge" : "badges"} this round!
            </p>
            {eligibleLevels.map(({ level }) => (
              <BadgeMint key={level} level={level} onSuccess={refetchBadges} />
            ))}
          </div>
        )}

        <div className="space-y-3">
          <ShareButton
            score={score}
            totalCorrect={totalCorrect}
            streak={newStreak}
            dayId={Math.floor(Date.now() / 86400000) - 20088}
          />
          {roundId && <AttestButton roundId={roundId} />}
        </div>

        <button
          onClick={() => window.location.reload()}
          className="w-full bg-base-gray hover:bg-gray-700 text-white font-semibold py-3 rounded-xl transition-colors"
        >
          View Leaderboard
        </button>
      </div>
    );
  }

  // Playing
  if (currentQuestion) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-6">
        {roundType === "channel" && (
          <div className="bg-blue-900/30 border border-blue-700 rounded-lg px-4 py-2 text-sm text-blue-300 text-center">
            Playing with popular community casts &mdash; follow more people for personalized rounds.
          </div>
        )}
        <RoundProgress
          current={currentIndex}
          total={questions.length}
          score={score}
        />
        <RoundCard
          castText={currentQuestion.castText}
          options={currentQuestion.options}
          questionIndex={currentIndex}
          totalQuestions={questions.length}
          selectedFid={selectedFid}
          isRevealed={isRevealed}
          correctFid={null}
          onSelect={handleSelect}
        />

        {isAnswered && (
          <div className="text-center">
            <button
              onClick={handleNext}
              className="bg-base-blue hover:bg-blue-700 text-white font-semibold px-8 py-3 rounded-xl transition-colors"
            >
              {isLastQuestion ? "See Results" : "Next Cast →"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}
