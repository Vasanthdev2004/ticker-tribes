import { ImageResponse } from "next/og";
import { configuredCup } from "@/lib/cups/config";
import { CUP_ID, CUP_SIDES, cupHeadline, cupPath, isCupSide, type Counts } from "@/lib/cups/rules";

export const runtime = "edge";
export const dynamic = "force-dynamic";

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

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const cup = CUP_ID.test(params.id) ? configuredCup(params.id) : undefined;
  if (!cup) return new Response("Cup not found", { status: 404 });

  const query = new URL(request.url).searchParams;
  const team = query.get("team");
  const side = isCupSide(team) ? team : undefined;
  const height = query.has("embed") ? 800 : 630;
  // Preview crawlers read only an already-published result. A share cannot trigger settlement.
  const published = await fetch(cup.origin + "/api" + cupPath(cup.id) + "?view=card", {
    cache: "no-store", signal: AbortSignal.timeout(3000),
  }).then(async (response) => response.ok ? await response.json() as { counts: Counts | null } : null).catch(() => null);
  const counts = published?.counts;
  const isInvite = !!side && !counts;
  const e = (n: number) => n.toLocaleString("en-US");

  // the site's share-image look (app/og/route.tsx): a white card in a Base-blue frame; the teams in Base Blue and Yellow
  const INK = "#0a0b0d";
  const MUTED = "#5b616e";
  const [medium, bold] = await Promise.all([font(500), font(700)]);
  const fonts = [
    ...(medium ? [{ name: "Geist", data: medium, weight: 500 as const, style: "normal" as const }] : []),
    ...(bold ? [{ name: "Geist", data: bold, weight: 700 as const, style: "normal" as const }] : []),
  ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: 28, background: "#0000ff", fontFamily: fonts.length ? "Geist" : "sans-serif" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "40px 48px", gap: 24, borderRadius: 40, background: "#ffffff", color: INK }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 26 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontWeight: 700, letterSpacing: "-0.03em" }}>
              <div style={{ display: "flex", width: 30, height: 30, border: "9px solid #0000ff", borderRadius: 30 }} />
              Ticker Tribes Cups
            </div>
            <div style={{ display: "flex", padding: "8px 20px", borderRadius: 999, background: "#eef0f3", fontWeight: 500 }}>{cup.symbol + " on Base"}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", fontWeight: 700, fontSize: 64, letterSpacing: "-0.045em", lineHeight: 1.02 }}>{cup.title}</div>
            <div style={{ display: "flex", fontSize: 28, color: MUTED }}>
              {counts ? cupHeadline(cup, counts) : isInvite ? "Back " + cup.teams[side] : "Same stock. Two communities."}
            </div>
          </div>
          <div style={{ flex: 1, display: "flex", gap: 18 }}>
            {CUP_SIDES.map((team) => (
              <div key={team} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 4, padding: "12px 32px", borderRadius: 28, background: team === "blue" ? "#0000ff" : "#ffd12f", color: team === "blue" ? "#ffffff" : INK, border: side === team ? "6px solid " + INK : "6px solid transparent" }}>
                {counts && <div style={{ display: "flex", fontSize: 104, fontWeight: 700, letterSpacing: "-0.05em", lineHeight: 1 }}>{String(counts[team])}</div>}
                <div style={{ display: "flex", fontSize: 38, fontWeight: 700, letterSpacing: "-0.03em" }}>{cup.teams[team]}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", color: MUTED, fontSize: 24 }}>
            <div>{counts ? "Final, replayable from Base" : "One point per wallet holding $1 at the close"}</div>
            <div>{"Base block #" + e(cup.closesAtBlock)}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height, fonts: fonts.length ? fonts : undefined, headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } },
  );
}
