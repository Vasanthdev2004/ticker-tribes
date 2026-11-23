// Regenerates src/tribeRegistryAbi.ts from the Foundry build. Needs forge on PATH.
//   pnpm --filter @ticker-tribes/shared gen:abi
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const contracts = join(here, "..", "..", "..", "contracts");
const json = execFileSync("forge", ["inspect", "TribeRegistry", "abi", "--json"], { cwd: contracts, encoding: "utf8" });
const abi = JSON.parse(json);

const out = `/**
 * TribeRegistry ABI, generated from contracts/src/TribeRegistry.sol with
 *   forge inspect TribeRegistry abi --json
 * Regenerate after changing the contract (see packages/shared/README.md).
 */
export const tribeRegistryAbi = ${JSON.stringify(abi, null, 2)} as const;
`;
writeFileSync(join(here, "..", "src", "tribeRegistryAbi.ts"), out);
console.log(`wrote ${abi.length} ABI entries`);
