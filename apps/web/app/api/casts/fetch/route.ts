import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getUserByWallet, getFollowingFids, getCastsByFids } from "@/lib/neynar";
import { filterCasts } from "@/lib/casts";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const neynarUser = await getUserByWallet(session.address);
    if (!neynarUser) {
      return NextResponse.json(
        { error: "Farcaster account not found for this wallet" },
        { status: 404 }
      );
    }

    const followingFids = await getFollowingFids(neynarUser.fid);
    if (followingFids.length < 5) {
      return NextResponse.json(
        { error: "Follow at least 5 Farcaster accounts to play" },
        { status: 400 }
      );
    }

    const rawCasts = await getCastsByFids(followingFids, {
      limit: 50,
      minReactions: 5,
      maxAgeDays: 30,
    });

    const filteredCasts = filterCasts(rawCasts);

    return NextResponse.json({
      casts: filteredCasts.slice(0, 50),
      totalFollowing: followingFids.length,
      totalCastsFound: filteredCasts.length,
    });
  } catch (error) {
    console.error("Cast fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch casts" },
      { status: 500 }
    );
  }
}
