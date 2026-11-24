import { page } from "@/lib/site/html";
import { appFooter } from "@/lib/site/pages";
import { warRoomPage } from "@/lib/site/war-room";

import { warRoomData } from "./data";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await warRoomData();
  const body = warRoomPage(data, appFooter());
  return data.war.available === false ? page(body, { headers: { "cache-control": "no-store" } }) : page(body);
}
