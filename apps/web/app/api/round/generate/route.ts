import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getUserByWallet, getFollowingFids, getCastsByFids, fetchChannelCasts } from "@/lib/neynar";
import { filterCasts } from "@/lib/casts";
import { generateRound } from "@/lib/round";
import { db } from "@/lib/db";
import { rounds, castQuestions } from "@/lib/db/schema";
import { getDayId } from "@/lib/utils";
import { eq, and } from "drizzle-orm";

// Popular channel IDs used when the user's follow graph doesn't yield enough casts.
// Per PRD §8: /base, /farcaster, /dev
const FALLBACK_CHANNEL_IDS = ["base", "farcaster", "dev"];

// Minimum valid casts required to start a round
const MIN_CASTS_FOR_ROUND = 10;

// Threshold below which we switch from follow-graph to channel fallback (PRD §6)
const FOLLOW_GRAPH_THRESHOLD = 50;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const dayId = getDayId();

  const existingRound = await db
    .select()
    .from(rounds)
    .where(
      and(
        eq(rounds.walletAddress, session.address),
        eq(rounds.dayId, dayId)
      )
    )
    .limit(1);

  if (existingRound.length > 0) {
    return NextResponse.json(
      { error: "Already played today", roundId: existingRound[0].id },
      { status: 409 }
    );
  }

  try {
    const neynarUser = await getUserByWallet(session.address);
    if (!neynarUser) {
      return NextResponse.json(
        { error: "Farcaster account not found" },
        { status: 404 }
      );
    }

    const followingFids = await getFollowingFids(neynarUser.fid);

    const rawCasts = await getCastsByFids(followingFids, {
      limit: 50,
      minReactions: 5,
      maxAgeDays: 30,
    });
    const filteredFollowCasts = filterCasts(rawCasts);

    let filteredCasts = filteredFollowCasts;
    let roundType: "follow" | "channel" = "follow";

    // Channel fallback: if follow graph yields fewer than the threshold, use popular channels.
    if (filteredFollowCasts.length < FOLLOW_GRAPH_THRESHOLD) {
      const channelRaw = await fetchChannelCasts(FALLBACK_CHANNEL_IDS, {
        limit: 100,
        minReactions: 10,
        minAgeDays: 7,
      });
      const channelFiltered = filterCasts(channelRaw);

      if (channelFiltered.length >= MIN_CASTS_FOR_ROUND) {
        filteredCasts = channelFiltered;
        roundType = "channel";
      } else if (filteredFollowCasts.length < MIN_CASTS_FOR_ROUND) {
        // Neither source has enough casts — fail gracefully.
        return NextResponse.json(
          {
            error:
              "Not enough casts available. Follow more people or try again later.",
          },
          { status: 400 }
        );
      }
      // else: follow casts are between MIN_CASTS_FOR_ROUND and FOLLOW_GRAPH_THRESHOLD —
      // use them as-is with roundType='follow'.
    }

    const round = generateRound(filteredCasts, 10);

    const [savedRound] = await db
      .insert(rounds)
      .values({
        dayId,
        walletAddress: session.address,
        score: 0,
        usdcPaid: "0",
        roundType,
      })
      .returning();

    await db.insert(castQuestions).values(
      round.questions.map((q, i) => ({
        roundId: savedRound.id,
        questionIndex: i,
        castHash: q.castHash,
        castText: q.castText,
        correctFid: q.correctFid,
        correctUsername: q.correctUsername,
        decoyFids: q.options
          .filter((o) => o.fid !== q.correctFid)
          .map((o) => o.fid),
        decoyUsernames: q.options
          .filter((o) => o.fid !== q.correctFid)
          .map((o) => o.username),
      }))
    );

    return NextResponse.json({
      roundId: savedRound.id,
      dayId,
      roundType,
      questions: round.questions.map((q, i) => ({
        index: i,
        castText: q.castText,
        options: q.options,
      })),
    });
  } catch (error) {
    console.error("Round generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate round" },
      { status: 500 }
    );
  }
}
