import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { validatePaymentProof } from "@/lib/x402";
import { POT_ADDRESS, ENTRY_FEE } from "@/lib/usdc";
import { db } from "@/lib/db";
import { rounds, dailyPots } from "@/lib/db/schema";
import { getDayId } from "@/lib/utils";
import { eq, and } from "drizzle-orm";
import {
  createPublicClient,
  http,
  decodeEventLog,
  parseAbiItem,
} from "viem";
import { base, baseSepolia } from "viem/chains";
import { CONTRACT_ADDRESSES, WhoCastedPotAbi } from "@/lib/contracts/abis";

// ─── viem public client ───────────────────────────────────────────────────────

const chainId = parseInt(process.env.NEXT_PUBLIC_CHAIN_ID ?? "8453", 10);
const chain = chainId === 84532 ? baseSepolia : base;

const publicClient = createPublicClient({
  chain,
  transport: http(),
});

// ─── RoundEntered event signature ─────────────────────────────────────────────

const ROUND_ENTERED_ABI_ITEM = parseAbiItem(
  "event RoundEntered(uint256 indexed dayId, address indexed player, uint256 amount)"
);

// ─── Route ────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { txHash, roundId } = await req.json();

  if (!txHash || !roundId) {
    return NextResponse.json(
      { error: "Missing txHash or roundId" },
      { status: 400 }
    );
  }

  const validation = validatePaymentProof(
    txHash,
    POT_ADDRESS,
    ENTRY_FEE.toString()
  );
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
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

    const potAddress = CONTRACT_ADDRESSES.pot;
    const todayDayId = getDayId();

    // ─── Contract path: verify RoundEntered event ─────────────────────────
    if (potAddress) {
      // Find the RoundEntered log emitted by the pot contract
      const potLog = receipt.logs.find(
        (log) =>
          log.address.toLowerCase() === potAddress.toLowerCase() &&
          log.topics[0] !== undefined
      );

      if (!potLog) {
        return NextResponse.json(
          { error: "No RoundEntered log found from pot contract" },
          { status: 400 }
        );
      }

      let decoded: { dayId: bigint; player: `0x${string}`; amount: bigint };
      try {
        const result = decodeEventLog({
          abi: WhoCastedPotAbi,
          eventName: "RoundEntered",
          data: potLog.data,
          topics: potLog.topics as any,
        });
        decoded = result.args as typeof decoded;
      } catch {
        return NextResponse.json(
          { error: "Failed to decode RoundEntered event" },
          { status: 400 }
        );
      }

      // Assert event parameters match expectations
      if (decoded.player.toLowerCase() !== session.address.toLowerCase()) {
        return NextResponse.json(
          { error: "Transaction player does not match connected wallet" },
          { status: 400 }
        );
      }
      if (Number(decoded.dayId) !== todayDayId) {
        return NextResponse.json(
          { error: "Transaction dayId does not match today" },
          { status: 400 }
        );
      }
      if (decoded.amount !== BigInt(1_000_000)) {
        return NextResponse.json(
          { error: "Entry amount does not match expected 1 USDC" },
          { status: 400 }
        );
      }
    } else {
      // ─── Legacy path: fall back to USDC transfer log check ────────────────
      console.warn(
        "[verify] NEXT_PUBLIC_POT_CONTRACT not set — falling back to USDC transfer log verification"
      );

      const USDC_MAINNET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
      const USDC_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

      const usdcLog = receipt.logs.find(
        (log) =>
          log.address.toLowerCase() === USDC_MAINNET.toLowerCase() ||
          log.address.toLowerCase() === USDC_SEPOLIA.toLowerCase()
      );

      if (!usdcLog) {
        return NextResponse.json(
          { error: "No USDC transfer found in transaction" },
          { status: 400 }
        );
      }
    }

    // ─── Mark entry valid in DB ───────────────────────────────────────────
    await db
      .update(rounds)
      .set({
        usdcPaid: "1",
        txHash: txHash,
      })
      .where(
        and(
          eq(rounds.id, roundId),
          eq(rounds.walletAddress, session.address)
        )
      );

    // Update daily pot totals
    const dayId = todayDayId;
    const [pot] = await db
      .select()
      .from(dailyPots)
      .where(eq(dailyPots.dayId, dayId))
      .limit(1);

    if (pot) {
      await db
        .update(dailyPots)
        .set({
          totalUsdc: (parseFloat(pot.totalUsdc) + 1).toString(),
          entrantsCount: pot.entrantsCount + 1,
        })
        .where(eq(dailyPots.dayId, dayId));
    } else {
      await db.insert(dailyPots).values({
        dayId,
        totalUsdc: "1",
        entrantsCount: 1,
      });
    }

    return NextResponse.json({ status: "verified", txHash, roundId });
  } catch (error: any) {
    console.error("Payment verification error:", error);
    return NextResponse.json(
      { error: "Failed to verify transaction" },
      { status: 500 }
    );
  }
}
