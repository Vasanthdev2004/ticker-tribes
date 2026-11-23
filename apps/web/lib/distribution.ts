/**
 * Prize distribution logic for WhoCasted? daily pot.
 *
 * Bucket rules (PRD §6):
 *   • 70% — top decile of entrants by score (ties broken by responseTimeMs asc)
 *   • 20% — perfect scorers (all 10 questions correct); rolls into topDecile if empty
 *   • 5%  — creator attribution pro-rata by correctGuessesOfTheirCast; rolls into house if empty
 *   • 5%  — house (houseAddress)
 *
 * All arithmetic uses integer USDC (6 decimals). Dust from rounding goes to house.
 * "Rolls into X" means the entire bucket amount is re-added to X's pool before split.
 */

export type WinnerLeaf = { wallet: `0x${string}`; amount: bigint };

export interface DistributionInput {
  /** Total USDC in the pot for the day (6 decimal integer, e.g. 1_000_000n = 1 USDC). */
  potTotal: bigint;
  /** All paid entrants with their aggregate score and avg response time. */
  entrants: Array<{
    wallet: `0x${string}`;
    score: number;
    responseTimeMs: number;
  }>;
  /** Wallets of players who answered ALL 10 questions correctly. */
  perfectScorers: `0x${string}`[];
  /** Per-cast-author: how many times their casts were correctly identified by others. */
  authorAttribution: Array<{
    wallet: `0x${string}`;
    correctGuessesOfTheirCast: number;
  }>;
  /** House wallet address. */
  houseAddress: `0x${string}`;
}

export interface DistributionResult {
  /** Final merged winner leaves (one entry per unique wallet, amounts summed). */
  winners: WinnerLeaf[];
  topDecileAmount: bigint;
  perfectAmount: bigint;
  houseAmount: bigint;
  creatorAmount: bigint;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Integer floor division. */
function floorDiv(a: bigint, b: bigint): bigint {
  return a / b;
}

/**
 * Split `total` equally among `count` recipients using integer division.
 * Returns [perRecipient, dust].
 */
function splitEvenly(total: bigint, count: number): [bigint, bigint] {
  if (count === 0) return [0n, total];
  const perRecipient = floorDiv(total, BigInt(count));
  const dust = total - perRecipient * BigInt(count);
  return [perRecipient, dust];
}

/**
 * Distribute `total` pro-rata among recipients by weight.
 * Dust (from rounding) accumulates and is returned as the second element.
 */
function distributeProRata(
  total: bigint,
  recipients: Array<{ wallet: `0x${string}`; weight: number }>
): [WinnerLeaf[], bigint] {
  const totalWeight = recipients.reduce((s, r) => s + r.weight, 0);
  if (totalWeight === 0) return [[], total];

  let distributed = 0n;
  const result: WinnerLeaf[] = [];

  for (const r of recipients) {
    const share = floorDiv(total * BigInt(r.weight), BigInt(totalWeight));
    result.push({ wallet: r.wallet, amount: share });
    distributed += share;
  }

  const dust = total - distributed;
  return [result, dust];
}

/** Merge duplicate wallets by summing their amounts. */
function mergeByWallet(leaves: WinnerLeaf[]): WinnerLeaf[] {
  const map = new Map<string, bigint>();
  for (const { wallet, amount } of leaves) {
    const key = wallet.toLowerCase();
    map.set(key, (map.get(key) ?? 0n) + amount);
  }
  return Array.from(map.entries()).map(([wallet, amount]) => ({
    wallet: wallet as `0x${string}`,
    amount,
  }));
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Compute the full distribution of a daily pot.
 *
 * This function is PURE — no DB or network calls. All inputs must be pre-loaded
 * by the cron route before calling this.
 */
export function computeDistribution(
  input: DistributionInput
): DistributionResult {
  const {
    potTotal,
    entrants,
    perfectScorers,
    authorAttribution,
    houseAddress,
  } = input;

  if (potTotal <= 0n) {
    throw new Error("computeDistribution: potTotal must be positive");
  }

  const rawWinners: WinnerLeaf[] = [];

  // ── Step 1: Compute nominal bucket amounts ───────────────────────────────
  // Use exact integer percentages. Dust (potTotal not divisible by 100) is
  // accounted for at the house step.
  let topDecileBudget = floorDiv(potTotal * 70n, 100n);
  let perfectBudget = floorDiv(potTotal * 20n, 100n);
  let creatorBudget = floorDiv(potTotal * 5n, 100n);
  // houseBudget = everything left after other buckets (captures any rounding dust)
  // We compute this at the end.

  // ── Step 2: Perfect scorers (20%) ────────────────────────────────────────
  // If empty → roll into topDecile.
  const uniquePerfect = [
    ...new Set(perfectScorers.map((w) => w.toLowerCase() as `0x${string}`)),
  ];
  if (uniquePerfect.length > 0) {
    const [perPerfect, perfectDust] = splitEvenly(
      perfectBudget,
      uniquePerfect.length
    );
    for (const w of uniquePerfect) {
      rawWinners.push({ wallet: w, amount: perPerfect });
    }
    // Dust from integer division goes to house (stays unaccounted, collected below)
    perfectBudget = perfectBudget - perfectDust; // amount actually distributed
  } else {
    // Roll entire perfect budget into topDecile
    topDecileBudget += perfectBudget;
    perfectBudget = 0n;
  }

  // ── Step 3: Top decile (70%, possibly augmented by perfect rollover) ─────
  if (entrants.length > 0) {
    // Sort by score desc, then responseTimeMs asc (faster = better on tiebreak)
    const sorted = [...entrants].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.responseTimeMs - b.responseTimeMs;
    });

    // Top 10% — at least 1 winner
    const decileCount = Math.max(1, Math.ceil(sorted.length * 0.1));
    const topDecile = sorted.slice(0, decileCount);

    const [perWinner, topDust] = splitEvenly(topDecileBudget, decileCount);
    for (const e of topDecile) {
      rawWinners.push({ wallet: e.wallet, amount: perWinner });
    }
    // topDust stays unaccounted → collected by house below
    topDecileBudget = topDecileBudget - topDust; // amount actually distributed
  } else {
    // No entrants → entire topDecile budget goes to house
    topDecileBudget = 0n;
  }

  // ── Step 4: Creator attribution (5%) ─────────────────────────────────────
  const validCreators = authorAttribution.filter(
    (a) => a.correctGuessesOfTheirCast > 0
  );
  if (validCreators.length > 0) {
    const [creatorLeaves, creatorDust] = distributeProRata(
      creatorBudget,
      validCreators.map((c) => ({
        wallet: c.wallet,
        weight: c.correctGuessesOfTheirCast,
      }))
    );
    rawWinners.push(...creatorLeaves);
    // creatorDust goes to house below
    creatorBudget = creatorBudget - creatorDust;
  } else {
    // No authors → roll into house
    creatorBudget = 0n;
  }

  // ── Step 5: House gets 5% + all unaccounted dust ─────────────────────────
  // Compute exactly how much was already allocated to non-house winners.
  const allocated = rawWinners.reduce((s, w) => s + w.amount, 0n);
  const houseAmount = potTotal - allocated;
  rawWinners.push({ wallet: houseAddress, amount: houseAmount });

  // ── Step 6: Merge same-wallet entries ────────────────────────────────────
  const winners = mergeByWallet(rawWinners);

  return {
    winners,
    topDecileAmount: topDecileBudget,
    perfectAmount: perfectBudget,
    houseAmount,
    creatorAmount: creatorBudget,
  };
}
