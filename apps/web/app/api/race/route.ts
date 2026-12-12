import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { RaceError } from "../../../lib/race/rules";
import { leaderboard, openRace, updateRace } from "../../../lib/race/store";

export const dynamic = "force-dynamic";
const cookie = "tt-racer";
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: unknown) {
  if (error instanceof RaceError) return json({ error: error.message }, error.status);
  return json({ error: "Online racing is unavailable. Try again or play a local race." }, 503);
}

export async function GET(req: NextRequest) {
  try {
    return json(await leaderboard(req.nextUrl.searchParams.get("course") ?? "", hash(req.cookies.get(cookie)?.value ?? "")));
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== req.nextUrl.origin) throw new RaceError("Open the game on this site.", 403);
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
        Number(req.headers.get("content-length")) > 4096) throw new RaceError("Invalid request.");
    const text = await req.text();
    if (text.length > 4096) throw new RaceError("Race update too large.");
    let cmd;
    try { cmd = JSON.parse(text); } catch { throw new RaceError("Invalid race update."); }
    if (!["find", "create", "ranked", "join", "leave", "start", "sync"].includes(cmd?.action))
      throw new RaceError("Unknown race action.");
    const oldKey = req.cookies.get(cookie)?.value;
    const key = oldKey && /^[0-9a-f]{48}$/.test(oldKey) ? oldKey : randomBytes(24).toString("hex");
    const id = hash(key);
    const result = cmd.action === "create" || cmd.action === "ranked"
      ? await openRace(cmd.course, id, cmd)
      : await updateRace(typeof cmd.code === "string" ? cmd.code : "", id, cmd);
    const response = json(result);
    if (key !== oldKey) response.cookies.set(cookie, key, {
      httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/api/race", maxAge: 31536000,
    });
    return response;
  } catch (e) {
    return failure(e);
  }
}
