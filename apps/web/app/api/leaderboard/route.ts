import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rounds, users } from "@/lib/db/schema";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { getDayId } from "@/lib/utils";
import { getSession } from "@/lib/session";
import { getCachedFollows } from "@/lib/follows";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "today";
  const scope = searchParams.get("scope") || "global"; // "global" | "friends"
  const limit = parseInt(searchParams.get("limit") || "100");
  const dayId = getDayId();

  // ── Friend scope: filter to follow graph ───────────────────────────────────
  let friendWallets: string[] | null = null;
  if (scope === "friends") {
    const session = await getSession();
    if (!session.address) {
      return NextResponse.json(
        { error: "Authentication required for friend leaderboard" },
        { status: 401 }
      );
    }

    // Resolve which wallets map to the followed FIDs
    const followedFids = await getCachedFollows(session.address);

    if (followedFids.length === 0) {
      // No follows in cache → return empty result immediately
      return NextResponse.json({
        type,
        scope: "friends",
        dayId,
        leaders: [],
        empty: true,
        emptyReason: "no_follows",
      });
    }

    // Map FIDs → wallet addresses via the users table
    const followedUsers = await db
      .select({ walletAddress: users.walletAddress })
      .from(users)
      .where(inArray(users.fid, followedFids));

    friendWallets = [
      session.address,
      ...followedUsers.map((u) => u.walletAddress),
    ];

    if (friendWallets.length === 1) {
      // Only the current user, no friends with accounts yet
      return NextResponse.json({
        type,
        scope: "friends",
        dayId,
        leaders: [],
        empty: true,
        emptyReason: "no_friends_with_accounts",
      });
    }
  }

  // ── Today leaderboard ──────────────────────────────────────────────────────
  if (type === "today") {
    let query = db
      .select({
        walletAddress: rounds.walletAddress,
        score: rounds.score,
        completedAt: rounds.completedAt,
        username: users.username,
        displayName: users.displayName,
      })
      .from(rounds)
      .innerJoin(users, eq(rounds.walletAddress, users.walletAddress))
      .where(
        friendWallets
          ? and(eq(rounds.dayId, dayId), inArray(rounds.walletAddress, friendWallets))
          : eq(rounds.dayId, dayId)
      )
      .orderBy(desc(rounds.score), rounds.completedAt)
      .limit(limit);

    const todayLeaders = await query;

    return NextResponse.json({
      type: "today",
      scope,
      dayId,
      leaders: todayLeaders.map((entry, i) => ({
        rank: i + 1,
        walletAddress: entry.walletAddress,
        username: entry.username || entry.walletAddress.slice(0, 8),
        displayName: entry.displayName || "Anonymous",
        score: entry.score,
        completedAt: entry.completedAt,
      })),
    });
  }

  // ── All-time leaderboard ───────────────────────────────────────────────────
  const allTimeLeaders = await db
    .select({
      walletAddress: users.walletAddress,
      username: users.username,
      displayName: users.displayName,
      totalCorrect: users.totalCorrect,
      totalPlayed: users.totalPlayed,
      currentStreak: users.currentStreak,
      longestStreak: users.longestStreak,
    })
    .from(users)
    .where(
      friendWallets
        ? and(
            sql`${users.totalPlayed} > 0`,
            inArray(users.walletAddress, friendWallets)
          )
        : sql`${users.totalPlayed} > 0`
    )
    .orderBy(desc(users.totalCorrect), desc(users.currentStreak))
    .limit(limit);

  return NextResponse.json({
    type: "alltime",
    scope,
    leaders: allTimeLeaders.map((entry, i) => ({
      rank: i + 1,
      walletAddress: entry.walletAddress,
      username: entry.username || entry.walletAddress.slice(0, 8),
      displayName: entry.displayName || "Anonymous",
      totalCorrect: entry.totalCorrect,
      totalPlayed: entry.totalPlayed,
      currentStreak: entry.currentStreak,
      longestStreak: entry.longestStreak,
    })),
  });
}
