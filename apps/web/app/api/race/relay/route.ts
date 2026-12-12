import { NextResponse } from "next/server";
import { RaceError } from "../../../../lib/race/rules";
import { relayOrigin } from "../../../../lib/relay/rules";
import { complete, prepare, publish, view } from "../../../../lib/relay/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const json = (v: unknown, status = 200) => NextResponse.json(v, { status, headers: { "Cache-Control": "no-store" } });

function failure(e: unknown) {
  if (e instanceof RaceError) return json({ error: e.message }, e.status);
  return json({ error: "Relay verification is temporarily unavailable. Please retry." }, 503);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    return json(await view(relayOrigin(request), searchParams.get("id") ?? "", searchParams.get("run")));
  } catch (e) { return failure(e); }
}

export async function POST(request: Request) {
  try {
    const origin = relayOrigin(request);
    if (request.headers.get("origin") !== origin) throw new RaceError("Open the relay on this site.", 403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      Number(request.headers.get("content-length")) > 46000) throw new RaceError("Invalid relay request.");
    const text = await request.text();
    if (text.length > 46000) throw new RaceError("Drive too long.");
    let input;
    try { input = JSON.parse(text); } catch { throw new RaceError("Invalid relay request."); }
    if (input?.action === "prepare") return json(await prepare(origin, input));
    if (input?.action === "publish") return json(await publish(origin, input));
    if (input?.action === "finish") return json(await complete(origin, input));
    throw new RaceError("Unknown relay action.");
  } catch (e) { return failure(e); }
}
