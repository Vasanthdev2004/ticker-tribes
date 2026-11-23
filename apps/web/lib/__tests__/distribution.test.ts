/**
 * Unit tests for computeDistribution.
 *
 * All amounts use 6-decimal USDC integers (1_000_000n = 1 USDC).
 */

import { describe, it, expect } from "vitest";
import { computeDistribution } from "../distribution";

const HOUSE = "0x0000000000000000000000000000000000000001" as `0x${string}`;

const makeWallet = (n: number) =>
  `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;

// Helper: build N entrants with given scores (and responseTimeMs = index * 100)
function makeEntrants(
  n: number,
  scoreOverride?: (i: number) => number
): Array<{ wallet: `0x${string}`; score: number; responseTimeMs: number }> {
  return Array.from({ length: n }, (_, i) => ({
    wallet: makeWallet(i + 10),
    score: scoreOverride ? scoreOverride(i) : 10 - i, // descending
    responseTimeMs: (i + 1) * 100,
  }));
}

describe("computeDistribution", () => {
  // ── 10 entrants, 1 top-decile winner ──────────────────────────────────────
  describe("10 entrants → 1 winner", () => {
    it("top decile is exactly 1 wallet (10% of 10 = 1)", () => {
      const entrants = makeEntrants(10);
      const pot = 10_000_000n; // 10 USDC

      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });

      // The top-decile winner (index 0, highest score)
      const winner = result.winners.find((w) => w.wallet === makeWallet(10));
      expect(winner).toBeDefined();

      // No perfect scorers → perfect budget (20%) rolls into topDecile
      // topDecile budget = 70% + 20% = 90% = 9_000_000n
      // 1 winner gets 9_000_000n
      expect(winner!.amount).toBe(9_000_000n);
    });

    it("house gets 5% + dust", () => {
      const pot = 10_000_000n;
      const entrants = makeEntrants(10);
      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });

      const house = result.winners.find((w) => w.wallet === HOUSE);
      expect(house).toBeDefined();
      // No creator budget → creator rolls into house
      // House base = 5% = 500_000; creator rollover = 5% = 500_000 → 1_000_000
      expect(house!.amount).toBe(1_000_000n);
    });

    it("total of all allocations equals potTotal", () => {
      const pot = 10_000_000n;
      const result = computeDistribution({
        potTotal: pot,
        entrants: makeEntrants(10),
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });
      const total = result.winners.reduce((s, w) => s + w.amount, 0n);
      expect(total).toBe(pot);
    });
  });

  // ── 100 entrants → 10 winners ─────────────────────────────────────────────
  describe("100 entrants → 10 top-decile winners", () => {
    it("exactly 10 wallets appear in top-decile", () => {
      const entrants = makeEntrants(100);
      const pot = 100_000_000n; // 100 USDC

      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });

      // makeEntrants(100) gives scores 10..(-89); top 10% = indices 0..9 = wallets 10..19
      const topWallets = Array.from({ length: 10 }, (_, i) => makeWallet(i + 10));
      for (const w of topWallets) {
        const winner = result.winners.find((x) => x.wallet === w);
        expect(winner).toBeDefined();
        // Each should get nonzero
        expect(winner!.amount).toBeGreaterThan(0n);
      }

      // Wallets 20..109 should not appear (they're in the bottom 90%)
      const loserWallet = makeWallet(20);
      const loser = result.winners.find((x) => x.wallet === loserWallet);
      expect(loser).toBeUndefined();
    });

    it("total of all allocations equals potTotal", () => {
      const pot = 100_000_000n;
      const result = computeDistribution({
        potTotal: pot,
        entrants: makeEntrants(100),
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });
      const total = result.winners.reduce((s, w) => s + w.amount, 0n);
      expect(total).toBe(pot);
    });
  });

  // ── Perfect bucket rollover ────────────────────────────────────────────────
  describe("perfect bucket rollover", () => {
    it("with no perfectScorers, 20% rolls into topDecile", () => {
      const pot = 1_000_000n; // 1 USDC
      const entrants = makeEntrants(10);
      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });

      // topDecile budget = 70% + 20% = 90% → 900_000
      // 1 winner gets 900_000
      const winner = result.winners.find((w) => w.wallet === makeWallet(10));
      expect(winner!.amount).toBe(900_000n);
      expect(result.perfectAmount).toBe(0n);
    });

    it("with perfectScorers, 20% is split among them only", () => {
      const pot = 1_000_000n;
      const entrants = makeEntrants(10);
      const perfectWallet = makeWallet(10); // same as top winner
      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [perfectWallet],
        authorAttribution: [],
        houseAddress: HOUSE,
      });

      // perfectBudget = 20% = 200_000; topDecile stays at 70% = 700_000
      // perfectWallet wins both → 700_000 + 200_000 = 900_000 after merge
      const winner = result.winners.find(
        (w) => w.wallet === perfectWallet.toLowerCase()
      );
      expect(winner).toBeDefined();
      expect(winner!.amount).toBe(900_000n);
    });
  });

  // ── Creator pro-rata ──────────────────────────────────────────────────────
  describe("creator pro-rata distribution", () => {
    it("distributes creator bucket proportionally to correctGuesses", () => {
      const pot = 1_000_000_000n; // 1000 USDC — large to avoid rounding noise
      const entrants = makeEntrants(10);
      const creatorA = makeWallet(200);
      const creatorB = makeWallet(201);

      // A had 3x the correct guesses of B → A gets 3/4, B gets 1/4 of creator bucket
      const result = computeDistribution({
        potTotal: pot,
        entrants,
        perfectScorers: [],
        authorAttribution: [
          { wallet: creatorA, correctGuessesOfTheirCast: 3 },
          { wallet: creatorB, correctGuessesOfTheirCast: 1 },
        ],
        houseAddress: HOUSE,
      });

      const aLeaf = result.winners.find(
        (w) => w.wallet === creatorA.toLowerCase()
      );
      const bLeaf = result.winners.find(
        (w) => w.wallet === creatorB.toLowerCase()
      );
      expect(aLeaf).toBeDefined();
      expect(bLeaf).toBeDefined();

      // creator budget = 5% of 1_000_000_000 = 50_000_000
      // A gets 3/4 = 37_500_000; B gets 1/4 = 12_500_000
      expect(aLeaf!.amount).toBe(37_500_000n);
      expect(bLeaf!.amount).toBe(12_500_000n);
    });

    it("with no valid attribution, creator budget rolls into house", () => {
      const pot = 1_000_000n;
      const result = computeDistribution({
        potTotal: pot,
        entrants: makeEntrants(10),
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });
      expect(result.creatorAmount).toBe(0n);

      // House should get 5% (house) + 5% (creator rollover) = 10% = 100_000
      const house = result.winners.find((w) => w.wallet === HOUSE);
      expect(house!.amount).toBe(100_000n);
    });
  });

  // ── House gets dust ───────────────────────────────────────────────────────
  describe("dust goes to house", () => {
    it("pot not evenly divisible — sum of winners equals potTotal", () => {
      // Choose a prime-ish pot that won't divide evenly into 3 parts
      const pot = 1_000_003n;
      const result = computeDistribution({
        potTotal: pot,
        entrants: makeEntrants(10),
        perfectScorers: [makeWallet(10), makeWallet(11), makeWallet(12)],
        authorAttribution: [
          { wallet: makeWallet(200), correctGuessesOfTheirCast: 7 },
        ],
        houseAddress: HOUSE,
      });
      const total = result.winners.reduce((s, w) => s + w.amount, 0n);
      expect(total).toBe(pot);
    });

    it("house amount is always positive", () => {
      const result = computeDistribution({
        potTotal: 1_000_000n,
        entrants: makeEntrants(10),
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      });
      const house = result.winners.find((w) => w.wallet === HOUSE);
      expect(house!.amount).toBeGreaterThan(0n);
    });
  });

  // ── Wallet merging ────────────────────────────────────────────────────────
  describe("wallet merging", () => {
    it("creator who also won top-decile has amounts summed into one leaf", () => {
      const topWallet = makeWallet(10); // highest score → top decile winner
      const pot = 1_000_000n;

      const result = computeDistribution({
        potTotal: pot,
        entrants: makeEntrants(10),
        perfectScorers: [],
        authorAttribution: [
          { wallet: topWallet, correctGuessesOfTheirCast: 5 },
        ],
        houseAddress: HOUSE,
      });

      // Only one entry for topWallet
      const matches = result.winners.filter(
        (w) => w.wallet === topWallet.toLowerCase()
      );
      expect(matches).toHaveLength(1);
      // Should have topDecile share + creator share
      expect(matches[0].amount).toBeGreaterThan(700_000n); // more than 70%
    });
  });

  // ── Edge case: throws on empty pot ────────────────────────────────────────
  it("throws for zero potTotal", () => {
    expect(() =>
      computeDistribution({
        potTotal: 0n,
        entrants: makeEntrants(10),
        perfectScorers: [],
        authorAttribution: [],
        houseAddress: HOUSE,
      })
    ).toThrow();
  });

  // ── Tiebreaking by responseTimeMs ─────────────────────────────────────────
  it("tiebreak: faster response time wins over slower for same score", () => {
    // 10 entrants all with score=5; first in time (responseTimeMs asc) wins
    const entrants = Array.from({ length: 10 }, (_, i) => ({
      wallet: makeWallet(i + 10),
      score: 5, // all tied
      responseTimeMs: (10 - i) * 100, // wallet 10 is slowest (1000ms), wallet 19 is fastest (100ms)
    }));
    // After sort: fastest = wallet 19 (responseTimeMs=100) wins
    const result = computeDistribution({
      potTotal: 10_000_000n,
      entrants,
      perfectScorers: [],
      authorAttribution: [],
      houseAddress: HOUSE,
    });

    // wallet 19 should be the top-decile winner
    const winner = result.winners.find((w) => w.wallet === makeWallet(19));
    expect(winner).toBeDefined();
    expect(winner!.amount).toBeGreaterThan(0n);
  });
});
