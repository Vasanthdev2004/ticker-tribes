import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";

export async function GET() {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Fetch the current user's referral_count
  const [me] = await db
    .select({ referralCount: users.referralCount })
    .from(users)
    .where(eq(users.walletAddress, session.address))
    .limit(1);

  if (!me) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Fetch the most recent 10 invitees (users where referred_by = session.address)
  const recentInvitees = await db
    .select({
      walletAddress: users.walletAddress,
      username: users.username,
      displayName: users.displayName,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.referredBy, session.address))
    .orderBy(desc(users.createdAt))
    .limit(10);

  return NextResponse.json({
    count: me.referralCount,
    recentInvitees: recentInvitees.map((u) => ({
      walletAddress: u.walletAddress,
      username: u.username || u.walletAddress.slice(0, 8),
      displayName: u.displayName || "Anonymous",
      joinedAt: u.createdAt,
    })),
  });
}
