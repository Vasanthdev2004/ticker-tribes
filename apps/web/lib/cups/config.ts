import { parseCupRules, type CupRules } from "./rules";

export function configuredCups(): CupRules[] {
  if (!process.env.TICKER_CUPS) return [];
  const data: unknown = JSON.parse(process.env.TICKER_CUPS);
  if (!Array.isArray(data)) throw new Error("TICKER_CUPS must be an array");
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS ?? "";
  const cups = data.map((cup: unknown) => parseCupRules(cup, origin, registry));
  if (new Set(cups.map(({ id }) => id)).size !== cups.length) throw new Error("Cup IDs must be unique");
  return cups;
}

export function configuredCup(id: string) {
  return configuredCups().find((cup) => cup.id === id);
}
