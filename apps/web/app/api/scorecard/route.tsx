import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const score = parseInt(searchParams.get("score") || "0");
  const totalCorrect = parseInt(searchParams.get("correct") || "0");
  const streak = parseInt(searchParams.get("streak") || "0");
  const dayId = parseInt(searchParams.get("day") || "0");

  return new ImageResponse(
    (
      <div
        style={{
          background: "#0A0B0D",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "24px",
          }}
        >
          <div style={{ fontSize: "28px", color: "#6B7280", letterSpacing: "2px" }}>
            WHOCASTED? — DAY {dayId}
          </div>
          <div style={{ fontSize: "96px", fontWeight: "bold", color: "#FFFFFF" }}>
            {score}
          </div>
          <div style={{ fontSize: "36px", color: "#9CA3AF" }}>
            {totalCorrect}/10 correct
          </div>
          {streak >= 3 && (
            <div style={{ fontSize: "28px", color: "#F97316", display: "flex", alignItems: "center", gap: "8px" }}>
              🔥 {streak} day streak
            </div>
          )}
          <div style={{ marginTop: "32px", fontSize: "20px", color: "#4B5563" }}>
            Can you beat my score?
          </div>
        </div>
      </div>
    ),
    { width: 600, height: 400 }
  );
}
