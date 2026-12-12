/**
 * The site's share image (og:image), 1200x630: the headline of the home page and the founding army marks, in the
 * second design (Base Blue, white, Geist). It shows no figures, so it cannot go stale. lib/site/shell2.ts points
 * every page without its own picture here.
 */
import { FOUNDING_STOCKS } from "@ticker-tribes/shared";
import { ImageResponse } from "next/og";

import { stockLogo } from "@/lib/stock-logos";

export const runtime = "edge";

const BLUE = "#0000ff"; // Base Blue (brand.base.org/color)
const INK = "#0a0b0d";
const MUTED = "#5b616e";
const TILE = "#eef0f3";

async function font(weight: 500 | 700): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Geist:wght@${weight}&display=swap`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) })).text();
    const url = css.match(/src: url\(([^)]+)\) format\('(?:truetype|opentype)'\)/)?.[1];
    if (!url) return null;
    return await (await fetch(url, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) })).arrayBuffer();
  } catch {
    return null; // the default face is used
  }
}

/** A company mark from this deployment as a data URI; null when there is none or it cannot be read. */
async function markUri(src: string | null, origin: string): Promise<string | null> {
  if (!src) return null;
  try {
    const res = await fetch(new URL(src, origin), { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return `data:image/svg+xml;base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const [medium, bold, ...marks] = await Promise.all([font(500), font(700), ...FOUNDING_STOCKS.map((t) => markUri(stockLogo(t.ticker).src, req.url))]);
  const fonts = [
    ...(medium ? [{ name: "Geist", data: medium, weight: 500 as const, style: "normal" as const }] : []),
    ...(bold ? [{ name: "Geist", data: bold, weight: 700 as const, style: "normal" as const }] : []),
  ];
  const S = 84;
  // ?embed=1: 3:2, the shape a Farcaster embed needs (the layout stretches with the height)
  const height = new URL(req.url).searchParams.has("embed") ? 800 : 630;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: 28, background: BLUE, fontFamily: fonts.length ? "Geist" : "sans-serif" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "48px 56px", borderRadius: 40, background: "#ffffff" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", width: 34, height: 34, borderRadius: 34, border: `10px solid ${BLUE}` }} />
              <div style={{ fontSize: 30, fontWeight: 700, color: INK, letterSpacing: "-0.03em" }}>Ticker Tribes</div>
            </div>
            <div style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: BLUE, color: "#ffffff", fontSize: 24, fontWeight: 700 }}>Tokenized stocks on Base</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 700, color: INK, letterSpacing: "-0.05em", lineHeight: 1.02 }}>
              <div>Army leaderboards</div>
              <div>for Base stocks.</div>
            </div>
            <div style={{ fontSize: 32, color: MUTED }}>Hold $1 of a stock, join its army, fight the Weekend War.</div>
          </div>

          <div style={{ display: "flex", gap: 16 }}>
            {FOUNDING_STOCKS.map((t, i) => {
              const l = stockLogo(t.ticker);
              const uri = marks[i];
              const inner = Math.round(S * (l.wide ? 0.74 : 0.56));
              return (
                <div key={t.ticker} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: S, height: S, borderRadius: 22, background: TILE }}>
                  {uri ? <img src={uri} width={inner} height={inner} style={{ objectFit: "contain" }} /> : <div style={{ fontSize: 22, fontWeight: 700, color: l.colour, letterSpacing: "-0.04em" }}>{t.ticker}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    ),
    { width: 1200, height, fonts: fonts.length ? fonts : undefined, headers: { "cache-control": "public, max-age=0, s-maxage=3600" } },
  );
}
