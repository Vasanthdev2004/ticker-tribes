import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { issueRoundAttestation } from "@/lib/eas";
import { db } from "@/lib/db";
import { rounds } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { keccak256, toBytes } from "viem";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { roundId } = await req.json();

  if (!roundId) {
    return NextResponse.json(
      { error: "Missing roundId" },
      { status: 400 }
    );
  }

  const [round] = await db
    .select()
    .from(rounds)
    .where(eq(rounds.id, roundId))
    .limit(1);

  if (!round || !round.completedAt) {
    return NextResponse.json(
      { error: "Round not found or not completed" },
      { status: 400 }
    );
  }

  if (round.walletAddress !== session.address) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const roundHash = keccak256(
    toBytes(`${round.id}:${round.dayId}:${round.score}:${round.completedAt}`)
  );

  const attestationId = await issueRoundAttestation({
    wallet: session.address,
    dayId: round.dayId,
    score: round.score,
    timestamp: Math.floor(new Date(round.completedAt).getTime() / 1000),
    roundHash,
  });

  if (!attestationId) {
    return NextResponse.json(
      { error: "Failed to issue attestation" },
      { status: 500 }
    );
  }

  // Store attestation ID on round
  await db
    .update(rounds)
    .set({ attestationId })
    .where(eq(rounds.id, roundId));

  return NextResponse.json({
    status: "attested",
    attestationId,
    roundId,
  });
}
