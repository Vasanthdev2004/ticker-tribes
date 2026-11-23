import { describe, expect, it } from "vitest";

import { cardModel, recruitUrl, shareLinks, shareText, streakLine, type SoldierMember } from "../card";
import type { Army } from "../data";

const A = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8";
const army = (id: number, ticker: string, activeMembers: number): Army => ({ id, ticker, token: "0x", open: true, members: activeMembers, activeMembers, activeValueUsdMicros: "0", snapshotAt: null });
const armies = [army(1, "NVDA", 10), army(2, "TSLA", 30)];
const member: SoldierMember = {
  account: A,
  tribeId: 1,
  enlistedAt: 1795813200,
  firstEnlistedAt: 1795813200, // Fri 27 Nov 2026
  referrer: null,
  active: true,
  valueUsdMicros: "136000000",
  currentStreak: 6,
  longestStreak: 9,
  recruitCount: 2,
  defections: 0,
  soldierNumber: 142,
};

describe("cardModel", () => {
  it("builds the card from the indexer's record", () => {
    expect(cardModel(member, armies)).toMatchObject({ ticker: "NVDA", company: "Nvidia", soldierNumber: 142, enlisted: "27 Nov", streak: 6, recruits: 2, holding: "$136.00", armyRank: 2, armyActive: 10, rank: "Sergeant", rankLevel: 3, nextRank: "Lieutenant in 1 more day" });
  });
  it("is null for a wallet that never enlisted or has left", () => {
    expect(cardModel(null, armies)).toBeNull();
    expect(cardModel({ ...member, tribeId: null }, armies)).toBeNull();
  });
  it("says so when the wallet is inactive", () => {
    const c = cardModel({ ...member, active: false, currentStreak: 0 }, armies)!;
    expect(streakLine(c)).toBe("Inactive: below $1 at the last snapshot");
    expect(c.rank).toBe("Recruit");
    expect(shareText(c)).not.toContain("streak");
  });
});

describe("sharing", () => {
  const c = cardModel(member, armies)!;
  const origin = "https://tickertribes.example";

  it("writes the post", () => {
    expect(shareText(c)).toBe("Sergeant of the NVDA Army · Soldier #142\n6-day hold streak\n2 recruits\n\nPick your stock. Join its army.");
  });
  it("puts the sharer's wallet in every link, so recruits count", () => {
    expect(recruitUrl(origin, c)).toBe(`${origin}/army/NVDA?ref=${A}`);
    const l = shareLinks(origin, c);
    expect(l.url).toBe(`${origin}/soldier/${A}?ref=${A}`);
    for (const link of [l.x, l.farcaster, l.telegram]) expect(decodeURIComponent(link)).toContain(`/soldier/${A}?ref=${A}`);
    expect(l.x.startsWith("https://x.com/intent/post?text=")).toBe(true);
  });
});
