import { NextRequest, NextResponse } from "next/server";
import { verifySiweMessage } from "@/lib/siwe";
import { getSession, setSession } from "@/lib/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { message, signature } = await req.json();

    if (!message || !signature) {
      return NextResponse.json(
        { error: "Missing message or signature" },
        { status: 400 }
      );
    }

    await getSession();
    const { address, success } = await verifySiweMessage(message, signature);

    if (!success || !address) {
      return NextResponse.json(
        { error: "Invalid signature" },
        { status: 401 }
      );
    }

    const wallet = address.toLowerCase();

    // Upsert user in database
    const existing = await db
      .select({ walletAddress: users.walletAddress })
      .from(users)
      .where(eq(users.walletAddress, wallet))
      .limit(1);

    const isNewUser = existing.length === 0;

    if (isNewUser) {
      // Check for referral — client sends referrer wallet in x-tickertribes-ref header
      const refHeader = req.headers.get("x-tickertribes-ref");
      const refWallet =
        refHeader &&
        /^0x[0-9a-fA-F]{40}$/.test(refHeader) &&
        refHeader.toLowerCase() !== wallet
          ? refHeader.toLowerCase()
          : null;

      // Validate referrer exists
      let validRef: string | null = null;
      if (refWallet) {
        const [referrer] = await db
          .select({ walletAddress: users.walletAddress })
          .from(users)
          .where(eq(users.walletAddress, refWallet))
          .limit(1);
        if (referrer) validRef = refWallet;
      }

      // Insert new user (with referral if valid)
      await db.insert(users).values({
        walletAddress: wallet,
        lastSeenAt: new Date(),
        referredBy: validRef ?? undefined,
      });

      // Increment referrer's referral_count in the same logical transaction
      if (validRef) {
        await db
          .update(users)
          .set({ referralCount: sql`${users.referralCount} + 1` })
          .where(eq(users.walletAddress, validRef));
      }
    } else {
      await db
        .update(users)
        .set({ lastSeenAt: new Date() })
        .where(eq(users.walletAddress, wallet));
    }

    await setSession({ address: wallet });

    return NextResponse.json({ address: wallet });
  } catch (error) {
    console.error("Auth verify error:", error);
    return NextResponse.json(
      { error: "Verification failed" },
      { status: 500 }
    );
  }
}
