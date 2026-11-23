/**
 * GET /api/cron/distribute?dayId=<n>
 *
 * Daily prize distribution cron job. Called by Vercel Cron at 00:05 UTC every day.
 *
 * Flow:
 *  1. Auth: Bearer CRON_SECRET header check.
 *  2. Determine dayId (yesterday UTC by default; ?dayId=n overrides for backfill).
 *  3. Read all paid rounds for that dayId.
 *  4. If no paid entrants → log and exit 200.
 *  5. Aggregate per-wallet: best score, avg response time across questions.
 *  6. Identify perfect scorers (all 10 questions answered correctly).
 *  7. Compute author attribution (for each correctly-guessed cast, credit the author).
 *  8. Read daily_pots.total_usdc as potTotal.
 *  9. computeDistribution() → winners array.
 * 10. buildMerkleTree(winners) → root.
 * 11. Update daily_pots: merkle_root, distributed=true, merkle_leaves (jsonb).
 * 12. Submit distributePot(dayId, merkleRoot) onchain via backend signer wallet.
 *     Skipped if NEXT_PUBLIC_POT_CONTRACT is unset (dry-run mode).
 * 13. Save distribution_tx_hash.
 * 14. Return JSON summary.
 *
 * Environment variables required:
 *   CRON_SECRET               — secret shared with Vercel Cron
 *   HOUSE_ADDRESS             — house wallet address (0x...)
 *   BACKEND_SIGNER_PRIVATE_KEY— hot wallet private key for distributePot() onchain tx
 *   NEXT_PUBLIC_POT_CONTRACT  — (optional) proxy contract address; if unset → dry-run
 *   DATABASE_URL              — Neon postgres
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rounds, castQuestions, dailyPots, users } from "@/lib/db/schema";
import { eq, and, gt, sql } from "drizzle-orm";
import { computeDistribution } from "@/lib/distribution";
import {
  buildMerkleTree,
  serializeLeaves,
  deserializeLeaves,
} from "@/lib/merkle";
import { WhoCastedPotAbi, CONTRACT_ADDRESSES } from "@/lib/contracts/abis";
import {
  createWalletClient,
  createPublicClient,
  http,
  type Chain,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns dayId for yesterday UTC (days since Unix epoch). */
function yesterdayDayId(): number {
  const nowMs = Date.now();
  // floor to start of today UTC in ms, then subtract one day
  const yesterdayMs = nowMs - (nowMs % 86_400_000) - 86_400_000;
  return Math.floor(yesterdayMs / 86_400_000);
}

/** Pick the viem chain based on NEXT_PUBLIC_CHAIN_ID. */
function getChain(): Chain {
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "84532");
  return chainId === 8453 ? base : baseSepolia;
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const authHeader = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── 2. Resolve dayId ───────────────────────────────────────────────────────
  const { searchParams } = new URL(req.url);
  const dayIdParam = searchParams.get("dayId");
  const dayId = dayIdParam ? parseInt(dayIdParam, 10) : yesterdayDayId();

  if (isNaN(dayId) || dayId < 0) {
    return NextResponse.json({ error: "Invalid dayId" }, { status: 400 });
  }

  console.log(`[distribute] Starting distribution for dayId=${dayId}`);

  // ── Guard: already distributed? ───────────────────────────────────────────
  const [existingPot] = await db
    .select()
    .from(dailyPots)
    .where(eq(dailyPots.dayId, dayId))
    .limit(1);

  if (existingPot?.distributed) {
    console.log(`[distribute] dayId=${dayId} already distributed — skipping`);
    return NextResponse.json(
      { dayId, message: "Already distributed", distributed: true },
      { status: 200 }
    );
  }

  // ── 3. Read paid rounds ────────────────────────────────────────────────────
  // usdc_paid > 0 means the player paid the entry fee
  const paidRounds = await db
    .select({
      id: rounds.id,
      walletAddress: rounds.walletAddress,
      score: rounds.score,
    })
    .from(rounds)
    .where(
      and(
        eq(rounds.dayId, dayId),
        gt(rounds.usdcPaid, "0") // numeric > '0' string comparison is safe for positive values
      )
    );

  // ── 4. No entrants → exit gracefully ──────────────────────────────────────
  if (paidRounds.length === 0) {
    console.log(`[distribute] No paid entrants for dayId=${dayId} — skipping`);
    return NextResponse.json(
      { dayId, message: "No paid entrants", entrantCount: 0 },
      { status: 200 }
    );
  }

  const roundIds = paidRounds.map((r) => r.id);

  // ── 5. Aggregate per-wallet: best score + avg response time ───────────────
  // Fetch all answers for these rounds
  const allAnswers = await db
    .select({
      roundId: castQuestions.roundId,
      isCorrect: castQuestions.isCorrect,
      responseTimeMs: castQuestions.responseTimeMs,
      correctFid: castQuestions.correctFid,
    })
    .from(castQuestions)
    .where(
      // Drizzle inArray helper — build an OR condition manually for compatibility
      sql`${castQuestions.roundId} = ANY(${sql.raw(
        `ARRAY[${roundIds.map((id) => `'${id}'`).join(",")}]::uuid[]`
      )})`
    );

  // Map roundId → walletAddress for quick lookup
  const roundWalletMap = new Map<string, string>(
    paidRounds.map((r) => [r.id, r.walletAddress])
  );

  // Per-wallet aggregation: score = correct answer count, avgResponseTimeMs
  const walletStats = new Map<
    string,
    { correctCount: number; totalResponseMs: number; answerCount: number }
  >();

  // Per-wallet perfect tracking: count of correct answers
  const walletCorrectCount = new Map<string, number>();

  // Per-correctFid: how many times they were correctly guessed
  const fidCorrectGuesses = new Map<number, number>();

  for (const answer of allAnswers) {
    const wallet = roundWalletMap.get(answer.roundId);
    if (!wallet) continue;

    const stats = walletStats.get(wallet) ?? {
      correctCount: 0,
      totalResponseMs: 0,
      answerCount: 0,
    };

    if (answer.isCorrect) {
      stats.correctCount += 1;
      // Track per-author attribution
      if (answer.correctFid) {
        fidCorrectGuesses.set(
          answer.correctFid,
          (fidCorrectGuesses.get(answer.correctFid) ?? 0) + 1
        );
      }
    }
    if (answer.responseTimeMs != null) {
      stats.totalResponseMs += answer.responseTimeMs;
      stats.answerCount += 1;
    }

    walletStats.set(wallet, stats);
    walletCorrectCount.set(wallet, stats.correctCount);
  }

  // Build entrants array for computeDistribution
  const entrants = paidRounds.map((r) => {
    const stats = walletStats.get(r.walletAddress) ?? {
      correctCount: r.score,
      totalResponseMs: 5000,
      answerCount: 10,
    };
    return {
      wallet: r.walletAddress as `0x${string}`,
      score: stats.correctCount,
      responseTimeMs:
        stats.answerCount > 0
          ? Math.round(stats.totalResponseMs / stats.answerCount)
          : 5000,
    };
  });

  // ── 6. Identify perfect scorers (all 10 questions correct) ────────────────
  const perfectScorers: `0x${string}`[] = [];
  for (const [wallet, correctCount] of walletCorrectCount.entries()) {
    if (correctCount >= 10) {
      perfectScorers.push(wallet as `0x${string}`);
    }
  }

  // ── 7. Author attribution ─────────────────────────────────────────────────
  // Map correctFid → wallet via users table
  const fidsToLookup = [...fidCorrectGuesses.keys()];
  let authorAttribution: Array<{
    wallet: `0x${string}`;
    correctGuessesOfTheirCast: number;
  }> = [];

  if (fidsToLookup.length > 0) {
    const authorUsers = await db
      .select({ fid: users.fid, walletAddress: users.walletAddress })
      .from(users)
      .where(
        sql`${users.fid} = ANY(${sql.raw(
          `ARRAY[${fidsToLookup.join(",")}]::integer[]`
        )})`
      );

    authorAttribution = authorUsers
      .filter((u) => u.fid != null)
      .map((u) => ({
        wallet: u.walletAddress as `0x${string}`,
        correctGuessesOfTheirCast: fidCorrectGuesses.get(u.fid!) ?? 0,
      }))
      .filter((a) => a.correctGuessesOfTheirCast > 0);
  }

  // ── 8. Read potTotal ───────────────────────────────────────────────────────
  const houseAddress = (process.env.HOUSE_ADDRESS as `0x${string}`) ?? null;
  if (!houseAddress) {
    console.error("[distribute] HOUSE_ADDRESS not configured");
    return NextResponse.json(
      { error: "HOUSE_ADDRESS env var not set" },
      { status: 503 }
    );
  }

  const potTotal = existingPot
    ? BigInt(Math.round(parseFloat(existingPot.totalUsdc) * 1_000_000))
    : BigInt(paidRounds.length) * BigInt(1_000_000); // fallback: 1 USDC per entrant

  if (potTotal <= BigInt(0)) {
    console.log(`[distribute] potTotal is 0 for dayId=${dayId} — skipping`);
    return NextResponse.json(
      { dayId, message: "Zero pot total", entrantCount: paidRounds.length },
      { status: 200 }
    );
  }

  // ── 9. Compute distribution ────────────────────────────────────────────────
  const distribution = computeDistribution({
    potTotal,
    entrants,
    perfectScorers,
    authorAttribution,
    houseAddress,
  });

  console.log(
    `[distribute] Distribution computed: ${distribution.winners.length} winners, ` +
      `topDecile=${distribution.topDecileAmount}, perfect=${distribution.perfectAmount}, ` +
      `house=${distribution.houseAmount}, creator=${distribution.creatorAmount}`
  );

  // ── 10. Build Merkle tree ──────────────────────────────────────────────────
  const merkleTree = buildMerkleTree(distribution.winners);
  const merkleRoot = merkleTree.root;
  const serializedLeaves = serializeLeaves(merkleTree._inputs);

  console.log(`[distribute] Merkle root: ${merkleRoot}`);

  // ── 11. Update daily_pots (pre-chain write) ────────────────────────────────
  // Write leaves and mark distributed=true before the onchain tx so the data
  // is always present even if the onchain tx fails (can be retried).
  await db
    .insert(dailyPots)
    .values({
      dayId,
      totalUsdc: (Number(potTotal) / 1_000_000).toFixed(6),
      entrantsCount: paidRounds.length,
      distributed: false, // set true after onchain tx
      merkleRoot,
      merkleLeaves: serializedLeaves,
    })
    .onConflictDoUpdate({
      target: dailyPots.dayId,
      set: {
        merkleRoot,
        merkleLeaves: sql`excluded.merkle_leaves`,
        entrantsCount: paidRounds.length,
      },
    });

  // ── 12. Submit distributePot() onchain ────────────────────────────────────
  const potContractAddress = CONTRACT_ADDRESSES.pot;
  const signerKey = process.env.BACKEND_SIGNER_PRIVATE_KEY as
    | `0x${string}`
    | undefined;

  let txHash: string | null = null;
  let dryRun = false;

  if (!potContractAddress || !signerKey) {
    console.warn(
      "[distribute] NEXT_PUBLIC_POT_CONTRACT or BACKEND_SIGNER_PRIVATE_KEY not set — dry-run mode"
    );
    dryRun = true;
  } else {
    try {
      const chain = getChain();
      const account = privateKeyToAccount(signerKey);
      const walletClient = createWalletClient({
        account,
        chain,
        transport: http(),
      });

      txHash = await walletClient.writeContract({
        address: potContractAddress,
        abi: WhoCastedPotAbi,
        functionName: "distributePot",
        args: [BigInt(dayId), merkleRoot as `0x${string}`],
      });

      console.log(`[distribute] distributePot() tx: ${txHash}`);
    } catch (err) {
      console.error("[distribute] onchain tx failed:", err);
      return NextResponse.json(
        {
          error: "Onchain distributePot() failed",
          detail: String(err),
          dayId,
          merkleRoot,
          dryRun: false,
        },
        { status: 500 }
      );
    }
  }

  // ── 13. Save tx hash + mark distributed ───────────────────────────────────
  await db
    .update(dailyPots)
    .set({
      distributed: true,
      distributionTxHash: txHash ?? undefined,
    })
    .where(eq(dailyPots.dayId, dayId));

  // ── 14. Return summary ─────────────────────────────────────────────────────
  return NextResponse.json({
    dayId,
    entrantCount: paidRounds.length,
    winnerCount: distribution.winners.length,
    potTotal: potTotal.toString(),
    topDecileAmount: distribution.topDecileAmount.toString(),
    perfectAmount: distribution.perfectAmount.toString(),
    houseAmount: distribution.houseAmount.toString(),
    creatorAmount: distribution.creatorAmount.toString(),
    merkleRoot,
    txHash,
    dryRun,
  });
}
