import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { rounds, castQuestions, users } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getDayId } from "@/lib/utils";
import { computeStreak } from "@/lib/streak";

interface SubmitBody {
  roundId: string;
  answers: {
    questionIndex: number;
    selectedFid: number;
    responseTimeMs: number;
  }[];
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body: SubmitBody = await req.json();
  const { roundId, answers } = body;

  if (!roundId || !answers) {
    return NextResponse.json(
      { error: "Missing roundId or answers" },
      { status: 400 }
    );
  }

  // Verify round belongs to user
  const [round] = await db
    .select()
    .from(rounds)
    .where(
      and(eq(rounds.id, roundId), eq(rounds.walletAddress, session.address))
    )
    .limit(1);

  if (!round) {
    return NextResponse.json({ error: "Round not found" }, { status: 404 });
  }

  if (round.completedAt) {
    return NextResponse.json(
      { error: "Round already submitted" },
      { status: 409 }
    );
  }

  // Get questions with correct answers
  const questions = await db
    .select()
    .from(castQuestions)
    .where(eq(castQuestions.roundId, roundId));

  // Calculate per-question score
  // Note: the streak bonus (+50 at streak≥3) uses the user's current_streak going INTO this round,
  // not mid-round. "streak" here is a local counter tracking correct-in-a-row within the round.
  let score = 0;
  let inRoundStreak = 0;
  const results: {
    questionIndex: number;
    selectedFid: number;
    correctFid: number;
    isCorrect: boolean;
    points: number;
    responseTimeMs: number;
  }[] = [];

  for (const answer of answers) {
    const question = questions.find(
      (q) => q.questionIndex === answer.questionIndex
    );
    if (!question) continue;

    const isCorrect = answer.selectedFid === question.correctFid;
    let points = 0;

    if (isCorrect) {
      inRoundStreak++;
      points = inRoundStreak >= 3 ? 150 : 100; // Streak bonus
      score += points;
    } else {
      inRoundStreak = 0;
    }

    results.push({
      questionIndex: answer.questionIndex,
      selectedFid: answer.selectedFid,
      correctFid: question.correctFid,
      isCorrect,
      points,
      responseTimeMs: answer.responseTimeMs,
    });

    // Update question with answer
    await db
      .update(castQuestions)
      .set({
        answerFid: answer.selectedFid,
        isCorrect,
        responseTimeMs: answer.responseTimeMs,
      })
      .where(eq(castQuestions.id, question.id));
  }

  const totalCorrect = results.filter((r) => r.isCorrect).length;

  // Update round
  await db
    .update(rounds)
    .set({
      score,
      completedAt: new Date(),
    })
    .where(eq(rounds.id, roundId));

  // Determine whether this was a paid round (usdc_paid > 0)
  const isPaidRound = parseFloat(round.usdcPaid ?? "0") > 0;
  const todayDayId = getDayId();

  // Update user stats
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.walletAddress, session.address))
    .limit(1);

  if (user) {
    const { newStreak, newLongestStreak } = computeStreak(
      user.currentStreak,
      user.longestStreak,
      user.lastPaidDayId ?? null,
      todayDayId,
      isPaidRound
    );

    const updatePayload: Partial<typeof users.$inferSelect> = {
      totalCorrect: user.totalCorrect + totalCorrect,
      totalPlayed: user.totalPlayed + 1,
      currentStreak: newStreak,
      longestStreak: newLongestStreak,
    };

    // Only advance lastPaidDayId on paid rounds
    if (isPaidRound) {
      updatePayload.lastPaidDayId = todayDayId;
    }

    await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.walletAddress, session.address));

    return NextResponse.json({
      score,
      totalCorrect,
      totalQuestions: 10,
      streak: newStreak,
      results,
    });
  }

  return NextResponse.json({
    score,
    totalCorrect,
    totalQuestions: 10,
    streak: 0,
    results,
  });
}
