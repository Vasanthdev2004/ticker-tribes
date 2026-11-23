/**
 * The Shareholder Card as a 1200x630 PNG: /card/0x… . Drawn from the indexer's record of that wallet; the URL
 * carries only the address. Used as the share image of /soldier/0x… .
 */
import { ImageResponse } from "next/og";

import { cardModel, streakLine, type SoldierMember } from "@/lib/site/card";
import { getArmies } from "@/lib/site/data";

export const runtime = "edge";

const BLUE = "#0052ff";
const INK = "#f4f6fa";
const MUTED = "#9aa1ad";

async function font(weight: 400 | 500): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@${weight}&display=swap`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) })
    ).text();
    const url = css.match(/src: url\(([^)]+)\) format\('(?:truetype|opentype)'\)/)?.[1];
    if (!url) return null;
    return await (await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) })).arrayBuffer();
  } catch {
    return null; // the default face is used
  }
}

async function member(address: string): Promise<SoldierMember | null> {
  try {
    const base = (process.env.INDEXER_URL ?? "http://localhost:42069").replace(/\/$/, "");
    const res = await fetch(`${base}/members/${address}`, { next: { revalidate: 30 }, signal: AbortSignal.timeout(4000) });
    return res.ok ? ((await res.json()) as SoldierMember) : null;
  } catch {
    return null;
  }
}

function Fig({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 24, color: MUTED }}>{label}</div>
      <div style={{ fontSize: 44, fontWeight: 500, color: INK, letterSpacing: "-0.02em" }}>{value}</div>
    </div>
  );
}

export async function GET(_req: Request, { params }: { params: { address: string } }) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(params.address)) return new Response("Not a wallet address", { status: 400 });
  const [m, { armies }, regular, medium] = await Promise.all([member(params.address.toLowerCase()), getArmies(), font(400), font(500)]);
  const c = cardModel(m, armies);
  const fonts = [
    ...(regular ? [{ name: "Plex", data: regular, weight: 400 as const, style: "normal" as const }] : []),
    ...(medium ? [{ name: "Plex", data: medium, weight: 500 as const, style: "normal" as const }] : []),
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          padding: 48,
          background: `linear-gradient(135deg, #3d7bff 0%, ${BLUE} 45%, #0a3fd6 100%)`,
          fontFamily: fonts.length ? "Plex" : "sans-serif",
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "44px 52px",
            borderRadius: 28,
            background: "#0a0b0d",
            border: "1px solid rgba(255,255,255,0.14)",
            boxShadow: "0 40px 80px rgba(0,0,0,0.45)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ display: "flex", padding: "8px 18px", borderRadius: 10, background: BLUE, color: "#fff", fontSize: 28, fontWeight: 500 }}>{c ? c.ticker : "10 armies"}</div>
              <div style={{ fontSize: 26, color: MUTED }}>{c ? `${c.company} stock on Base` : "Tokenized stocks on Base"}</div>
            </div>
            <div style={{ fontSize: 26, color: INK, fontWeight: 500 }}>Ticker Tribes</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 96, fontWeight: 500, color: INK, letterSpacing: "-0.035em", lineHeight: 1 }}>{c ? `${c.ticker} Army` : "Join an army"}</div>
            <div style={{ fontSize: 40, color: c ? INK : MUTED }}>{c ? `${c.rank} · Soldier #${c.soldierNumber} · ${streakLine(c)}` : "Hold $1 of a stock in your own wallet"}</div>
          </div>

          {c ? (
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: 64 }}>
                <Fig label="Enlisted" value={c.enlisted} />
                <Fig label="Recruits" value={String(c.recruits)} />
                <Fig label="Army rank" value={`#${c.armyRank} of 10`} />
              </div>
              <div style={{ fontSize: 26, color: MUTED }}>{c.wallet}</div>
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 30, color: MUTED }}>Armies fight every weekend, Friday 21:00 UTC to Sunday night</div>
          )}
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: fonts.length ? fonts : undefined, headers: { "cache-control": "public, max-age=0, s-maxage=60" } },
  );
}
