/**
 * Cached Farcaster follow-graph helper.
 *
 * getCachedFollows(wallet) returns the list of FIDs that `wallet` follows on Farcaster.
 * Results are cached in the `user_follows` table for 1 hour to avoid hammering Neynar.
 */

import { db } from "@/lib/db";
import { userFollows, users } from "@/lib/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { getFollowingFids } from "@/lib/neynar";

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Returns FIDs that the given wallet follows.
 * Uses the DB cache; re-fetches from Neynar when stale or empty.
 */
export async function getCachedFollows(wallet: string): Promise<number[]> {
  const walletLower = wallet.toLowerCase();
  const cutoff = new Date(Date.now() - CACHE_TTL_MS);

  // Check cache
  const cached = await db
    .select({ followedFid: userFollows.followedFid, cachedAt: userFollows.cachedAt })
    .from(userFollows)
    .where(
      and(
        eq(userFollows.walletAddress, walletLower),
        gt(userFollows.cachedAt, cutoff)
      )
    );

  if (cached.length > 0) {
    return cached.map((r) => r.followedFid);
  }

  // Cache miss — look up FID for this wallet, then fetch from Neynar
  const [userRow] = await db
    .select({ fid: users.fid })
    .from(users)
    .where(eq(users.walletAddress, walletLower))
    .limit(1);

  if (!userRow?.fid) {
    return [];
  }

  const fids = await getFollowingFids(userRow.fid);
  if (fids.length === 0) {
    return [];
  }

  // Delete stale cache entries for this wallet
  await db
    .delete(userFollows)
    .where(eq(userFollows.walletAddress, walletLower));

  // Insert fresh entries
  await db.insert(userFollows).values(
    fids.map((fid) => ({
      walletAddress: walletLower,
      followedFid: fid,
      cachedAt: new Date(),
    }))
  );

  return fids;
}
