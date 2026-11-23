import { page } from "@/lib/site/html";
import { appFooter } from "@/lib/site/pages";
import { warRoomPage } from "@/lib/site/war-room";

import { warRoomData } from "./data";

export const dynamic = "force-dynamic";

export async function GET() {
  return page(warRoomPage(await warRoomData(), appFooter()));
}
