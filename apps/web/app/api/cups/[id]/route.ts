import { NextResponse } from "next/server";
import { configuredCup } from "@/lib/cups/config";
import { CUP_ID } from "@/lib/cups/rules";
import { checkIn, checkInInput, cupApiError, getCupState } from "@/lib/cups/service";
import { readRoster } from "@/lib/cups/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Context = { params: { id: string } };

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function handleError(error: unknown) {
  const { status, message } = cupApiError(error);
  return json({ error: message }, status);
}

export async function GET(request: Request, { params }: Context) {
  try {
    const rules = CUP_ID.test(params.id) ? configuredCup(params.id) : undefined;
    if (!rules) return json({ error: "Cup not found." }, 404);
    if (new URL(request.url).searchParams.get("view") === "card") {
      return json({ counts: (await readRoster(rules))?.result?.counts ?? null });
    }
    return json({ rules, ...await getCupState(rules) });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const rules = CUP_ID.test(params.id) ? configuredCup(params.id) : undefined;
    if (!rules) return json({ error: "Cup not found." }, 404);
    // Check-ins come from the site that the wallet signs for. They use no cookies or server sessions.
    if (request.headers.get("origin") !== rules.origin) return json({ error: "Open the official Cup link to check in." }, 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Send the signed check-in as JSON." }, 415);
    }
    if (Number(request.headers.get("content-length")) > 10_000) return json({ error: "Check-in is too large." }, 413);
    const text = await request.text();
    if (text.length > 10_000) return json({ error: "Check-in is too large." }, 413);
    let input: unknown;
    try { input = JSON.parse(text); }
    catch { return json({ error: "Malformed check-in." }, 400); }
    const entry = checkInInput(input);
    return json({ side: await checkIn(rules, entry) });
  } catch (error) {
    return handleError(error);
  }
}
