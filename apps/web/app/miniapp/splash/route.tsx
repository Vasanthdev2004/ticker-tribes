import { ImageResponse } from "next/og";

export const runtime = "edge";

/** The Mini App splash picture, 200x200: the ring mark in white on Base Blue (the splash background). */
export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0000ff" }}>
        <div style={{ display: "flex", width: 112, height: 112, borderRadius: 112, border: "34px solid #ffffff" }} />
      </div>
    ),
    { width: 200, height: 200, headers: { "cache-control": "public, max-age=0, s-maxage=86400" } },
  );
}
