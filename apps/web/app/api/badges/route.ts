import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { badges } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get("wallet");
  if (!wallet) {
    return NextResponse.json({ error: "Missing wallet" }, { status: 400 });
  }
  const userBadges = await db.select().from(badges).where(eq(badges.walletAddress, wallet.toLowerCase()));
  return NextResponse.json({ badges: userBadges });
}
