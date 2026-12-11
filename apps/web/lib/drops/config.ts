import type { Hex } from "viem";
import { parseDropRules, type DropRules } from "./rules";

export interface ConfiguredDrop {
  rules: DropRules;
  hostSignature: Hex | null;
}

/** TICKER_DROPS: a JSON array of Drops (docs/DROPS.md). The rules of a Drop never change; a changed Drop gets a new id. */
export function configuredDrops(): ConfiguredDrop[] {
  if (!process.env.TICKER_DROPS) return [];
  const data: unknown = JSON.parse(process.env.TICKER_DROPS);
  if (!Array.isArray(data)) throw new Error("TICKER_DROPS must be an array");
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS ?? "";
  const drops = data.map((drop: unknown) => parseDropRules(drop, origin, registry));
  if (new Set(drops.map(({ rules }) => rules.id)).size !== drops.length) throw new Error("Drop IDs must be unique");
  return drops;
}

export const configuredDrop = (id: string) => configuredDrops().find(({ rules }) => rules.id === id);
