import { liveJson } from "@/lib/site/war-room";

import { warRoomData } from "../data";

export const dynamic = "force-dynamic";

/** The War Room's refresh: board numbers, chart and feed. The indexer reads behind it are cached for 30 seconds. */
export async function GET() {
  return Response.json(liveJson(await warRoomData()), { headers: { "cache-control": "public, max-age=15" } });
}
