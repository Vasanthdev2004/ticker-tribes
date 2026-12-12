import { createHash, createHmac, randomBytes } from "node:crypto";
import { sealData, unsealData } from "iron-session";
import { NextResponse, type NextRequest } from "next/server";

import { getVoteEligibility } from "../../../../lib/stocks/catalog";
import { readVotes, setVote } from "../../../../lib/stocks/votes";

export const dynamic = "force-dynamic";
const cookie = "tt-stock-vote";
const ttl = 365 * 24 * 60 * 60;
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const unavailable = () => json({ error: "Voting is temporarily unavailable. Try again later." }, 503);
const invalid = () => json({ error: "Choose a stock or withdraw your vote." }, 400);

function password() {
  const secret = process.env.SESSION_SECRET;
  if (!secret && (process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.DATABASE_URL)) {
    throw new Error("Voting needs a session secret");
  }
  return secret;
}

// Issue the identity on GET. A blocked cookie or an interrupted first POST should
// never create a vote the visitor cannot see, change or retry with the same key.
async function voterKey(request: NextRequest, secret?: string) {
  const value = request.cookies.get(cookie)?.value;
  if (!value) return null;
  const key = secret
    ? (await unsealData<{ stockVoter?: string }>(value, { password: secret, ttl })).stockVoter
    : value;
  return key && /^[0-9a-f]{64}$/.test(key) ? key : null;
}
const digest = (key: string) => createHash("sha256").update(key).digest("hex");

export async function GET(request: NextRequest) {
  try {
    const secret = password();
    const existing = await voterKey(request, secret);
    const key = existing ?? randomBytes(32).toString("hex");
    const response = json(await readVotes(digest(key)));
    if (!existing) {
      const value = secret ? await sealData({ stockVoter: key }, { password: secret, ttl }) : key;
      response.cookies.set(cookie, value, {
        httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:" || process.env.NODE_ENV === "production",
        path: "/api/stocks/votes", maxAge: ttl,
      });
    }
    return response;
  } catch { return unavailable(); }
}

export async function POST(request: NextRequest) {
  const { headers, nextUrl } = request;
  const host = headers.get("host") ?? nextUrl.host;
  if (headers.get("origin") !== nextUrl.protocol + "//" + host ||
      (headers.has("sec-fetch-site") && headers.get("sec-fetch-site") !== "same-origin")) {
    return json({ error: "Open the stock directory on this site to vote." }, 403);
  }
  if (headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
      Number(headers.get("content-length")) > 256) return invalid();

  let choice: string | null;
  try {
    const body = await request.text();
    if (body.length > 256) return invalid();
    const data = JSON.parse(body);
    if (Object.keys(data).length !== 1 || (data.choice !== null &&
      (typeof data.choice !== "string" || !/^0x[a-f0-9]{40}$/i.test(data.choice)))) return invalid();
    choice = data.choice === null ? null : data.choice.toLowerCase();
  } catch { return invalid(); }

  try {
    const secret = password();
    const key = await voterKey(request, secret);
    if (!key) return json({ error: "Enable cookies and reload the directory to vote." }, 428);
    if (choice !== null) {
      const state = await getVoteEligibility(choice);
      if (state === "ineligible") return json({ error: "That stock is not open for voting." }, 409);
      if (state !== "eligible") return unavailable();
    }

    // Only trust the edge header on Vercel. The minute changes the digest so the
    // control table cannot link requests across windows. No raw IP is stored.
    const voter = digest(key);
    const source = process.env.VERCEL ? headers.get("x-vercel-forwarded-for") : null;
    const bucket = createHmac("sha256", secret ?? key)
      .update("stock-votes:" + Math.floor(Date.now() / 60000) + ":" + (source || voter)).digest("hex");
    if (!await setVote(voter, choice, bucket)) {
      return json({ error: "Too many votes on this network. Try again in a minute." }, 429);
    }
    return json(await readVotes(voter));
  } catch { return unavailable(); }
}
