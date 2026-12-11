import { NextResponse } from "next/server";
import { configuredDrop } from "@/lib/drops/config";
import { DROP_ID } from "@/lib/drops/rules";
import { checkInDrop, dropApiError, dropCheckInInput, getDropState } from "@/lib/drops/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Context = { params: { id: string } };

/** The proof is public and meant to be fetched by a host's own server, so GET allows any origin. */
function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}

function handleError(error: unknown) {
  const { status, message } = dropApiError(error);
  return json({ error: message }, status);
}

/** The Drop's state and its whole public proof: rules, fingerprint, host signature and every accepted entry. */
export async function GET(_request: Request, { params }: Context) {
  try {
    const drop = DROP_ID.test(params.id) ? configuredDrop(params.id) : undefined;
    if (!drop) return json({ error: "Drop not found." }, 404);
    return json(await getDropState(drop));
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const drop = DROP_ID.test(params.id) ? configuredDrop(params.id) : undefined;
    if (!drop) return json({ error: "Drop not found." }, 404);
    // Entries come from the site the wallet signs for. No cookies or sessions are involved.
    if (request.headers.get("origin") !== drop.rules.origin) return json({ error: "Open the official Drop link to join." }, 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Send the signed entry as JSON." }, 415);
    const text = await request.text();
    if (text.length > 10_000) return json({ error: "The entry is too large." }, 413);
    let input: unknown;
    try { input = JSON.parse(text); }
    catch { return json({ error: "Malformed entry." }, 400); }
    return json({ lane: await checkInDrop(drop, dropCheckInInput(input)) });
  } catch (error) {
    return handleError(error);
  }
}
