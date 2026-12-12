/**
 * The Drops shown on the site pages (home, /proof): each configured Drop with its accepted check-ins counted from the
 * stored entries. No chain read here; the Drop page and its public proof carry the full check. When the store cannot
 * be read, counts are null and the pages say so instead of showing a number.
 */
import { configuredDrops } from "../drops/config";
import { readDrop } from "../drops/store";
import { countLanes, dropCleared, dropHosts, dropPath, dropRulesHash, type DropLaneKey } from "../drops/rules";

export interface DropSummary {
  id: string;
  title: string;
  path: string;
  hosts: { name: string; url: string; release: string }[];
  lanes: Record<DropLaneKey, { name: string; symbol: string; target: number; count: number | null }>;
  rulesHash: string;
  snapshotBlock: number;
  countsAave: boolean;
  cleared: boolean;
}

export async function getDropSummaries(): Promise<DropSummary[]> {
  let drops;
  try {
    drops = configuredDrops();
  } catch {
    return [];
  }
  return Promise.all(
    drops.map(async ({ rules }) => {
      let counts: Record<DropLaneKey, number> | null = null;
      try {
        counts = countLanes((await readDrop(rules))?.entries ?? []);
      } catch {
        counts = null;
      }
      const lane = (k: DropLaneKey) => ({ name: rules.lanes[k].name, symbol: rules.lanes[k].symbol, target: rules.lanes[k].target, count: counts ? counts[k] : null });
      const lanes = { a: lane("a"), b: lane("b") };
      return {
        id: rules.id,
        title: rules.title,
        path: dropPath(rules.id),
        hosts: dropHosts(rules).map((h) => ({ name: h.name, url: h.url, release: h.release.title })),
        lanes,
        rulesHash: dropRulesHash(rules),
        snapshotBlock: rules.snapshotBlock,
        countsAave: !!rules.aave,
        cleared: !!counts && dropCleared(rules, counts),
      };
    }),
  );
}
