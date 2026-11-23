import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createPaymentRequest } from "@/lib/x402";
import { USDC_ADDRESS, POT_ADDRESS } from "@/lib/usdc";
import { db } from "@/lib/db";
import { rounds } from "@/lib/db/schema";
import { getDayId } from "@/lib/utils";
import { eq, and } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const dayId = getDayId();

  const existing = await db
    .select()
    .from(rounds)
    .where(
      and(
        eq(rounds.walletAddress, session.address),
        eq(rounds.dayId, dayId)
      )
    )
    .limit(1);

  if (existing.length > 0 && existing[0].usdcPaid !== "0") {
    return NextResponse.json({ status: "already_entered" });
  }

  const paymentRequest = createPaymentRequest(POT_ADDRESS, USDC_ADDRESS);

  return new NextResponse(JSON.stringify(paymentRequest), {
    status: 402,
    headers: {
      "Content-Type": "application/json",
      "X-Payment-Required": "true",
    },
  });
}
