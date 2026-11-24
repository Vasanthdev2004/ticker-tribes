import { liveJson } from "@/lib/site/war-room";

import { warRoomData } from "../data";

export const dynamic = "force-dynamic";

/** The War Room's refresh: board numbers, chart and feed. The indexer reads behind it are cached for 30 seconds. */
export async function GET() {
  const data = await warRoomData();
  if (data.war.available === false) {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
  return Response.json(liveJson(data), { headers: { "cache-control": "public, max-age=15" } });
}
