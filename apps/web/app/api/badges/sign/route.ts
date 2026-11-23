import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { badges, users } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { keccak256, encodeAbiParameters, parseAbiParameters } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CONTRACT_ADDRESSES } from "@/lib/contracts/abis";
import { levelToBadgeType, isEligibleForBadge } from "@/lib/badges";

/**
 * POST /api/badges/sign
 *
 * Body: { wallet: "0x...", level: 1|2|3|4, dayId: number }
 *
 * Returns { signature, level, dayId } — the client uses this to call
 * `badges.claimBadge(level, dayId, signature)` onchain.
 *
 * Signing format matches WhoCastedBadges._isValidSignature:
 *   bytes32 structHash = keccak256(abi.encode(address(this), msg.sender, level, dayId));
 *   bytes32 ethHash    = MessageHashUtils.toEthSignedMessageHash(structHash);
 *   address recovered  = ECDSA.recover(ethHash, signature);
 *
 * We replicate this with viem's `signMessage` which wraps the raw hash in the
 * EIP-191 prefix automatically (same as toEthSignedMessageHash).
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // ─── Parse + validate body ─────────────────────────────────────────────────
  let body: { wallet?: string; level?: number; dayId?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { wallet, level, dayId } = body;

  if (!wallet || typeof level !== "number" || typeof dayId !== "number") {
    return NextResponse.json(
      { error: "Missing required fields: wallet, level, dayId" },
      { status: 400 }
    );
  }

  if (![1, 2, 3, 4].includes(level)) {
    return NextResponse.json(
      { error: "level must be 1, 2, 3, or 4" },
      { status: 400 }
    );
  }

  // Wallet in body must match the authenticated session
  if (wallet.toLowerCase() !== session.address.toLowerCase()) {
    return NextResponse.json(
      { error: "wallet does not match authenticated session" },
      { status: 403 }
    );
  }

  const badgeType = levelToBadgeType(level);
  if (!badgeType) {
    return NextResponse.json({ error: "Invalid level" }, { status: 400 });
  }

  // ─── Check for existing badge (already minted) ─────────────────────────────
  const existing = await db
    .select()
    .from(badges)
    .where(
      and(
        eq(badges.walletAddress, session.address.toLowerCase()),
        eq(badges.badgeType, badgeType as any)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: "Badge already minted" }, { status: 409 });
  }

  // ─── Eligibility check ─────────────────────────────────────────────────────
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.walletAddress, session.address.toLowerCase()))
    .limit(1);

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // For "perfect" we trust that the client only requests this after a 10/10 round.
  // Full verification would require querying the round row; keeping simple for MVP.
  const eligible = isEligibleForBadge(badgeType, user.currentStreak, level === 4);
  if (!eligible) {
    return NextResponse.json(
      { error: `Not eligible for ${badgeType} badge` },
      { status: 400 }
    );
  }

  // ─── Signing ───────────────────────────────────────────────────────────────
  const badgesContractAddress = CONTRACT_ADDRESSES.badges;
  if (!badgesContractAddress) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_BADGES_CONTRACT not configured" },
      { status: 503 }
    );
  }

  const privateKey = process.env.ATTESTER_PRIVATE_KEY as
    | `0x${string}`
    | undefined;
  if (!privateKey) {
    return NextResponse.json(
      { error: "ATTESTER_PRIVATE_KEY not configured" },
      { status: 503 }
    );
  }

  // Replicate: keccak256(abi.encode(address(this), msg.sender, level, dayId))
  // abi.encode pads each value to 32 bytes (uint8 level is still padded to 32).
  const structHash = keccak256(
    encodeAbiParameters(
      parseAbiParameters("address, address, uint8, uint256"),
      [
        badgesContractAddress,
        wallet as `0x${string}`,
        level as unknown as number,
        BigInt(dayId),
      ]
    )
  );

  // toEthSignedMessageHash wraps as: "\x19Ethereum Signed Message:\n32" + structHash
  // viem's account.signMessage({ raw: bytes32 }) does exactly this.
  const account = privateKeyToAccount(privateKey);
  const signature = await account.signMessage({
    message: { raw: structHash as `0x${string}` },
  });

  return NextResponse.json({ signature, level, dayId });
}
