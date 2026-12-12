// Deploys TribeRegistry to Base mainnet and adds the ten armies. Forge's script cannot do it: it simulates on a
// local EVM first, and that EVM cannot run the B20 stock tokens the registry reads in addTribe.
//
//   Dry run (default, read-only, no key):
//     pnpm --filter deploy registry --from 0xYourDeployWallet
//   Deploy (sends 11 transactions, or 12 with OWNER_ADDRESS):
//     PRIVATE_KEY=0x... [OWNER_ADDRESS=0x...] pnpm --filter deploy registry --broadcast
//
// Run `forge build` in contracts/ first. RPC_URL defaults to publicnode. PRIVATE_KEY is read from the environment
// only; never put it in a file in this repo. With OWNER_ADDRESS the script starts the two-step ownership
// transfer; that owner then calls acceptOwnership().
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { FOUNDING_STOCKS, tribeRegistryAbi } from "@ticker-tribes/shared";
import {
  createPublicClient,
  createWalletClient,
  encodeDeployData,
  formatEther,
  getContractAddress,
  http,
  isAddress,
  parseEther,
  stringToHex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

const args = process.argv.slice(2);
const broadcast = args.includes("--broadcast");
const fromArg = args[args.indexOf("--from") + 1];
const rpc = process.env.RPC_URL ?? "https://base-rpc.publicnode.com";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "out", "TribeRegistry.sol", "TribeRegistry.json"), "utf8"));
const bytecode = artifact.bytecode.object as `0x${string}`;

const account = broadcast
  ? privateKeyToAccount((process.env.PRIVATE_KEY ?? fail("--broadcast needs PRIVATE_KEY in the environment")) as `0x${string}`)
  : null;
const deployer = (account?.address ?? (args.includes("--from") && isAddress(fromArg ?? "") ? fromArg : fail("dry run needs --from 0xYourDeployWallet"))) as Address;
const owner = process.env.OWNER_ADDRESS as Address | undefined;
if (owner && !isAddress(owner)) fail("OWNER_ADDRESS is not an address");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const client = createPublicClient({ chain: base, transport: http(rpc) });
if ((await client.getChainId()) !== 8453) fail("RPC_URL is not Base mainnet");

const armies = FOUNDING_STOCKS.map((t) => [stringToHex(t.ticker, { size: 8 }), t.address as Address, t.chainlinkFeed as Address] as const);
const nonce = await client.getTransactionCount({ address: deployer });
const registry = getContractAddress({ from: deployer, nonce: BigInt(nonce) });
const deployData = encodeDeployData({ abi: tribeRegistryAbi, bytecode, args: [deployer] });
const balance = await client.getBalance({ address: deployer });

// ── 1. Simulate everything on current Base state ────────────────────────────────────────────────────
type Result = { status: string; result?: unknown; gasUsed: bigint; error?: { message?: string } };
const blocks = await client.simulateBlocks({
  blocks: [
    {
      // The dry run lends the address gas money inside the simulation only.
      stateOverrides: broadcast ? [] : [{ address: deployer, balance: parseEther("1") }],
      calls: [
        { from: deployer, data: deployData },
        ...armies.map((a) => ({ from: deployer, to: registry, abi: tribeRegistryAbi, functionName: "addTribe", args: a })),
        { from: deployer, to: registry, abi: tribeRegistryAbi, functionName: "tribeCount" },
        { from: deployer, to: registry, abi: tribeRegistryAbi, functionName: "tribe", args: [10] },
      ] as never,
    },
  ],
});
const results = (blocks[0] as unknown as { calls: Result[] }).calls;
const names = ["deploy", ...FOUNDING_STOCKS.map((t) => `addTribe ${t.ticker}`), "tribeCount", "tribe(10)"];
const bad = results.findIndex((r) => r.status !== "success");
if (bad >= 0) fail(`Simulation failed at ${names[bad]}: ${results[bad]!.error?.message ?? "reverted"}`);
if (Number(results[11]!.result) !== 10) fail(`Simulation ended with ${results[11]!.result} armies, not 10`);

const gas = results.slice(0, 11).reduce((a, r) => a + r.gasUsed, 0n);
const fees = await client.estimateFeesPerGas();
// L2 execution fee with 2x headroom; the L1 data fee is extra and small.
const cost = gas * fees.maxFeePerGas * 2n;
console.log(`Simulation on Base (block ${await client.getBlockNumber()}): all 11 calls succeed.`);
console.log(`  deployer        ${deployer}  (nonce ${nonce}, balance ${formatEther(balance)} ETH)`);
console.log(`  registry        ${registry}`);
console.log(`  armies          ${FOUNDING_STOCKS.map((t, i) => `${i + 1} ${t.ticker}`).join(", ")}`);
console.log(`  gas             ${gas} in 11 transactions, about ${formatEther(cost)} ETH at twice the current fee`);
console.log(`  owner after     ${owner && owner.toLowerCase() !== deployer.toLowerCase() ? `${owner} (must call acceptOwnership)` : deployer}`);

if (!broadcast || !account) {
  console.log("\nDry run only. Nothing was sent. To deploy: set PRIVATE_KEY in your own terminal and add --broadcast.");
  process.exit(0);
}

// ── 2. Send ─────────────────────────────────────────────────────────────────────────────────────────
if (balance < cost) fail(`The deployer has ${formatEther(balance)} ETH on Base; it needs about ${formatEther(cost)}.`);
const wallet = createWalletClient({ account, chain: base, transport: http(rpc) });
const wait = async (hash: `0x${string}`, what: string) => {
  const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2 });
  if (receipt.status !== "success") fail(`${what} failed onchain: ${hash}`);
  console.log(`  ${what.padEnd(16)} ${hash}`);
  return receipt;
};

console.log("\nSending:");
const deployReceipt = await wait(await wallet.sendTransaction({ data: deployData }), "deploy");
if (deployReceipt.contractAddress?.toLowerCase() !== registry.toLowerCase()) fail(`Deployed to ${deployReceipt.contractAddress}, expected ${registry}`);
for (const [i, a] of armies.entries()) {
  await wait(await wallet.writeContract({ address: registry, abi: tribeRegistryAbi, functionName: "addTribe", args: a }), `addTribe ${FOUNDING_STOCKS[i]!.ticker}`);
}
if (owner && owner.toLowerCase() !== deployer.toLowerCase()) {
  await wait(await wallet.writeContract({ address: registry, abi: tribeRegistryAbi, functionName: "transferOwnership", args: [owner] }), "transferOwnership");
}

// ── 3. Check and record ─────────────────────────────────────────────────────────────────────────────
const count = await client.readContract({ address: registry, abi: tribeRegistryAbi, functionName: "tribeCount" });
if (Number(count) !== 10) fail(`The registry has ${count} armies, not 10`);
const record = { chainId: 8453, registry, deployBlock: Number(deployReceipt.blockNumber), deployer, pendingOwner: owner ?? null, deployTx: deployReceipt.transactionHash };
writeFileSync(join(root, "deployments.base.json"), `${JSON.stringify(record, null, 2)}\n`);

console.log(`\nDeployed. 10 armies. Recorded in deployments.base.json (public information, safe to commit).`);
console.log(`\nIndexer environment:\n  REGISTRY_ADDRESS=${registry}\n  REGISTRY_START_BLOCK=${record.deployBlock}`);
console.log(`\nWeb environment:\n  NEXT_PUBLIC_REGISTRY_ADDRESS=${registry}`);
console.log(`\nVerify the source on Basescan (needs a Basescan API key):\n  cd contracts && forge verify-contract ${registry} src/TribeRegistry.sol:TribeRegistry --chain base --constructor-args $(cast abi-encode "constructor(address)" ${deployer}) --etherscan-api-key <key>`);
