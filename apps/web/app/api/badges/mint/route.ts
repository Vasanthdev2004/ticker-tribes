import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { badges } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { createPublicClient, http, decodeEventLog } from "viem";
import { base, baseSepolia } from "viem/chains";
import { CONTRACT_ADDRESSES, WhoCastedBadgesAbi } from "@/lib/contracts/abis";
import { levelToBadgeType } from "@/lib/badges";

/**
 * POST /api/badges/mint
 *
 * Called by the client AFTER a successful `claimBadge` onchain tx to record
 * the badge in the database.
 *
 * Body: { txHash: "0x...", level: 1|2|3|4, dayId: number }
 *
 * The route:
 * 1. Fetches the tx receipt.
 * 2. Decodes the BadgeMinted event emitted by the badges contract.
 * 3. Asserts: player === session.address, level matches, emitter === badges contract.
 * 4. Inserts / upserts the badge row in the DB.
 *
 * Fallback (no NEXT_PUBLIC_BADGES_CONTRACT): behaves like the legacy DB-only path
 * and logs a warning.
 */

const chainId = parseInt(process.env.NEXT_PUBLIC_CHAIN_ID ?? "8453", 10);
const chain = chainId === 84532 ? baseSepolia : base;

const publicClient = createPublicClient({
  chain,
  transport: http(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: { txHash?: string; level?: number; dayId?: number; badgeType?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { txHash, level, dayId } = body;

  // Support legacy `badgeType` field so callers don't break before migration
  let resolvedBadgeType: string | null = body.badgeType ?? null;
  let resolvedLevel: number | null = level ?? null;

  if (resolvedLevel != null) {
    resolvedBadgeType = levelToBadgeType(resolvedLevel);
  } else if (resolvedBadgeType) {
    const typeMap: Record<string, number> = {
      bronze: 1,
      silver: 2,
      gold: 3,
      perfect: 4,
    };
    resolvedLevel = typeMap[resolvedBadgeType] ?? null;
  }

  if (!resolvedBadgeType) {
    return NextResponse.json(
      { error: "Missing or invalid level / badgeType" },
      { status: 400 }
    );
  }

  if (!["bronze", "silver", "gold", "perfect"].includes(resolvedBadgeType)) {
    return NextResponse.json({ error: "Invalid badge type" }, { status: 400 });
  }

  // ─── Duplicate guard ───────────────────────────────────────────────────────
  const existing = await db
    .select()
    .from(badges)
    .where(
      and(
        eq(badges.walletAddress, session.address.toLowerCase()),
        eq(badges.badgeType, resolvedBadgeType as any)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: "Badge already recorded" }, { status: 409 });
  }

  // ─── Contract verification path ───────────────────────────────────────────
  const badgesContractAddress = CONTRACT_ADDRESSES.badges;

  if (badgesContractAddress && txHash) {
    if (!txHash.startsWith("0x") || txHash.length !== 66) {
      return NextResponse.json({ error: "Invalid txHash" }, { status: 400 });
    }

    try {
      const receipt = await publicClient.getTransactionReceipt({
        hash: txHash as `0x${string}`,
      });

      if (!receipt || receipt.status !== "success") {
        return NextResponse.json(
          { error: "Transaction failed or not found" },
          { status: 400 }
        );
      }

      // Find the BadgeMinted log from the badges contract
      const badgeLog = receipt.logs.find(
        (log) =>
          log.address.toLowerCase() === badgesContractAddress.toLowerCase()
      );

      if (!badgeLog) {
        return NextResponse.json(
          { error: "No BadgeMinted log found from badges contract" },
          { status: 400 }
        );
      }

      let decoded: {
        player: `0x${string}`;
        level: number;
        tokenId: bigint;
        dayId: bigint;
      };
      try {
        const result = decodeEventLog({
          abi: WhoCastedBadgesAbi,
          eventName: "BadgeMinted",
          data: badgeLog.data,
          topics: badgeLog.topics as any,
        });
        decoded = result.args as typeof decoded;
      } catch {
        return NextResponse.json(
          { error: "Failed to decode BadgeMinted event" },
          { status: 400 }
        );
      }

      // Assert player matches
      if (decoded.player.toLowerCase() !== session.address.toLowerCase()) {
        return NextResponse.json(
          { error: "BadgeMinted player does not match session" },
          { status: 400 }
        );
      }

      // Assert level matches if provided
      if (resolvedLevel != null && decoded.level !== resolvedLevel) {
        return NextResponse.json(
          { error: "BadgeMinted level does not match requested level" },
          { status: 400 }
        );
      }

      // Use decoded values as source of truth
      const finalBadgeType = levelToBadgeType(decoded.level) ?? resolvedBadgeType;

      const [badge] = await db
        .insert(badges)
        .values({
          walletAddress: session.address.toLowerCase(),
          badgeType: finalBadgeType as any,
          tokenId: Number(decoded.tokenId),
          txHash,
        })
        .returning();

      return NextResponse.json({ status: "recorded", badge });
    } catch (error: any) {
      console.error("Badge mint recording error:", error);
      return NextResponse.json(
        { error: "Failed to verify badge transaction" },
        { status: 500 }
      );
    }
  }

  // ─── Legacy / pre-deploy fallback: DB-only record ─────────────────────────
  console.warn(
    "[badges/mint] NEXT_PUBLIC_BADGES_CONTRACT not set — recording badge without onchain verification"
  );

  const [badge] = await db
    .insert(badges)
    .values({
      walletAddress: session.address.toLowerCase(),
      badgeType: resolvedBadgeType as any,
      txHash: txHash ?? null,
    })
    .returning();

  return NextResponse.json({ status: "recorded", badge });
}
