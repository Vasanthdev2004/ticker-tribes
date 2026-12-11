import { ImageResponse } from "next/og";
import { configuredCup } from "@/lib/cups/config";
import { CUP_ID, CUP_SIDES, cupHeadline, cupPath, isCupSide, type Counts } from "@/lib/cups/rules";

export const runtime = "edge";
export const dynamic = "force-dynamic";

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

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 54, color: "#fff", background: "#111c32", gap: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#c3d7ff", fontSize: 25 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 30, height: 30, border: "8px solid #86acff", borderRadius: "50%" }} />
            Ticker Tribes Cups
          </div>
          <div>{cup.symbol + " on Base"}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", fontWeight: 700, fontSize: 54, letterSpacing: -2, lineHeight: 1.02 }}>{cup.title}</div>
          <div style={{ display: "flex", fontSize: 25, color: "#c3d7ff" }}>
            {counts ? cupHeadline(cup, counts) : isInvite ? "Back " + cup.teams[side] : "Same stock. Two communities."}
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", gap: 18 }}>
          {CUP_SIDES.map((team) => (
            <div key={team} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 3, textAlign: "center", padding: "10px 20px", borderRadius: 26, background: team === "blue" ? "#254ca0" : "#6a381f", border: side === team ? "3px solid #fff" : "3px solid transparent" }}>
              {counts && <div style={{ display: "flex", fontSize: 94, fontWeight: 700, lineHeight: 1 }}>{String(counts[team])}</div>}
              <div style={{ fontSize: 35, fontWeight: 700 }}>{cup.teams[team]}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", color: "#c3d7ff", fontSize: 23 }}>
          <div>{counts ? "Final verified holdings" : "One point per qualifying wallet"}</div>
          <div>{"Base block #" + e(cup.closesAtBlock)}</div>
        </div>
      </div>
    ),
    { width: 1200, height, headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } },
  );
}
