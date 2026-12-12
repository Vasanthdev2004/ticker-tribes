import { createHash } from "node:crypto";
import type { Address, Hex } from "viem";
import { BASE_CHAIN_ID, MIN_ACTIVE_USD_MICROS, tokenByTicker } from "@ticker-tribes/shared";
import { simulate, VERSION } from "../../public/race/relay-core.js";
import { RaceError } from "../race/rules";
import deployment from "../../../../deployments.base.json";

export type Leg = NonNullable<ReturnType<typeof simulate>>;
export type Ticket = {
  version: string; name: string; wallet: Address; nonce: string; origin: string; digest: string;
  registry: Address; block: string; hash: Hex; issued: number; expires: number;
};
export type Proof = Ticket & { signature: Hex; message: string; raw: string; valueUsdMicros: string };
export type Pass = { id: string; proof: Proof; leg: Leg; inputs: string; until: number };
export type Result = { id: string; pass: string; name: string; version: string; inputs: string; ms: number; split: number };
export const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const stock = tokenByTicker("NVDA")!;
export const reference = {
  registry: deployment.registry.toLowerCase() as Address, tribeId: 1, ticker: stock.ticker,
  token: stock.address, feed: stock.chainlinkFeed,
};

// Next's local server can supply a localhost request.url even when two devices
// opened the pilot through the same LAN address. Bind both to the actual Host.
export function relayOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(host))
    throw new RaceError("Invalid relay host.", 400);
  try { return new URL(url.protocol + "//" + host).origin; }
  catch { throw new RaceError("Invalid relay host.", 400); }
}

export function publicName(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(value))
    throw new RaceError("Use 2–14 letters, numbers, underscores or dashes.");
  return value;
}
export function code(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{24}$/.test(value)) throw new RaceError("Invalid relay link.");
  return value;
}
export function leg(inputs: unknown, start?: Leg) {
  const out = typeof inputs === "string" && simulate(inputs, start);
  if (!out) throw new RaceError("The drive did not end at the first crossing. Retry this leg.");
  return out;
}

export function message(t: Ticket) {
  return [
    "Ticker Tribes / Pass the Wheel", t.origin,
    "I opt in to publish my NVDAc captain drive, display name, wallet and proof. No transaction or approval.",
    "Palm Coast · " + t.version + " · NVDAc · tribe 1 · Base " + BASE_CHAIN_ID,
    "Captain " + t.name + " · " + t.wallet,
    "Registry " + t.registry + " · minimum USD micros " + MIN_ACTIVE_USD_MICROS,
    "Finalized block " + t.block + " · " + t.hash,
    "Driving inputs SHA-256 " + t.digest,
    "Nonce " + t.nonce,
    "Issued " + new Date(t.issued).toISOString(), "Expires " + new Date(t.expires).toISOString(),
  ].join("\n");
}
export function ticketValid(t: Ticket, origin: string, inputs: string, now: number) {
  if (t.origin !== origin || t.registry !== reference.registry || t.digest !== digest(inputs) || t.version !== VERSION)
    throw new RaceError("This signature request belongs to a different drive or site.", 409);
  if (now < t.issued || now >= t.expires) throw new RaceError("Verification expired. Request a fresh signature.", 410);
}

// First Friday at 21:00 UTC strictly after publication.
export function nextWeekend(ms: number) {
  const week = 7 * 86400000;
  const offset = 45 * 3600000; // Unix epoch was a Thursday
  return (Math.floor((ms - offset) / week) + 1) * week + offset;
}

export function finish(pass: Pass, name: string, inputs: string): Result {
  if (pass.proof.version !== VERSION) throw new RaceError("This course version has retired.", 410);
  const { ms } = leg(inputs, pass.leg);
  // Same finish and same display name produce the same immutable replay URL on retries.
  const id = digest([pass.id, publicName(name), inputs].join("/")).slice(0, 24);
  return { id, pass: pass.id, version: VERSION, name, inputs, ms, split: ms - pass.leg.ms };
}
