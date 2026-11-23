/**
 * GET /api/winnings/proof?dayId=<n>&wallet=0x...
 *
 * Returns { amount: string, proof: string[] } for a given winner or 404.
 *
 * The proof is deterministically regenerated from the merkle_leaves stored in
 * daily_pots. The same leaves in the same order always produce the same root,
 * so no root is recalculated from scratch — we just rebuild the tree from leaves
 * and call getProof().
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { dailyPots } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  buildMerkleTree,
  getProof,
  deserializeLeaves,
  type SerializedLeaf,
} from "@/lib/merkle";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const dayIdStr = searchParams.get("dayId");
  const wallet = searchParams.get("wallet");

  if (!dayIdStr || !wallet) {
    return NextResponse.json(
      { error: "Missing required params: dayId, wallet" },
      { status: 400 }
    );
  }

  const dayId = parseInt(dayIdStr, 10);
  if (isNaN(dayId)) {
    return NextResponse.json({ error: "Invalid dayId" }, { status: 400 });
  }

  // Normalize wallet to lowercase for comparison
  const walletLower = wallet.toLowerCase() as `0x${string}`;

  // ── Fetch pot record ───────────────────────────────────────────────────────
  const [pot] = await db
    .select()
    .from(dailyPots)
    .where(eq(dailyPots.dayId, dayId))
    .limit(1);

  if (!pot || !pot.distributed || !pot.merkleLeaves || !pot.merkleRoot) {
    return NextResponse.json(
      { error: "Distribution not found or not yet finalized for this day" },
      { status: 404 }
    );
  }

  // ── Find the wallet's leaf ─────────────────────────────────────────────────
  const leaves = pot.merkleLeaves as SerializedLeaf[];
  const winnerLeaf = leaves.find(
    (l) => l.wallet.toLowerCase() === walletLower
  );

  if (!winnerLeaf) {
    return NextResponse.json(
      { error: "Wallet not in winner set for this day" },
      { status: 404 }
    );
  }

  // ── Rebuild tree and generate proof ───────────────────────────────────────
  const inputs = deserializeLeaves(leaves);
  const tree = buildMerkleTree(inputs);

  // Sanity check: root should match what we stored
  if (tree.root.toLowerCase() !== (pot.merkleRoot as string).toLowerCase()) {
    console.error(
      `[proof] Root mismatch for dayId=${dayId}: stored=${pot.merkleRoot} computed=${tree.root}`
    );
    return NextResponse.json(
      { error: "Internal error: merkle root mismatch" },
      { status: 500 }
    );
  }

  const amount = BigInt(winnerLeaf.amount);
  const proof = getProof(tree, walletLower, amount);

  return NextResponse.json({
    dayId,
    wallet: walletLower,
    amount: winnerLeaf.amount,    // decimal string, 6-decimal USDC
    proof,                         // bytes32[] ready for claimWinnings()
    merkleRoot: pot.merkleRoot,
  });
}
