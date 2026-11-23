/**
 * Day-1 kill checks for Ticker Tribes (docs/PLAN.md, section 3). Read-only: no keys, no transactions.
 *
 *   Check 1 (partial)  Price of small buys: optional 0x quotes for $1 / $5 / $20 of USDC into each stock,
 *                      compared with the Chainlink price. The real test is still a manual $5 buy from your wallet.
 *   Check 2            Transfer policies: sender / receiver / executor policy per token, pause state, and
 *                      simulated transfers (eth_call, nothing is sent) from a real holder to a fresh wallet,
 *                      to a contract, and from a contract holder.
 *   Check 3            Indexing: Transfer logs readable with eth_getLogs, and B20 reads (uiMultiplier etc.).
 *
 * Environment:
 *   RPC_URL          Base mainnet RPC (default https://base-rpc.publicnode.com; mainnet.base.org refuses eth_getLogs)
 *   LOOKBACK_BLOCKS  how many recent blocks to scan for Transfer logs (default 20000, about 11 hours)
 *   LOG_CHUNK        blocks per eth_getLogs call (default 1000; ranges the RPC refuses are split automatically)
 *   LOG_DELAY_MS     pause between eth_getLogs calls (default 300) to stay under public RPC rate limits
 *   ZEROX_API_KEY    optional, enables the 0x price quotes for check 1
 *   TICKERS          optional comma-separated subset, e.g. NVDA,TSLA
 *
 * Run: pnpm --filter kill-checks check
 */
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  B20_POLICY_REGISTRY,
  CHAINLINK_FEED_DECIMALS,
  STOCK_TOKENS,
  type StockToken,
} from "@ticker-tribes/shared";
import {
  type Address,
  BaseError,
  createPublicClient,
  encodeFunctionData,
  formatUnits,
  getAddress,
  http,
} from "viem";
import { base } from "viem/chains";

import { ALWAYS_ALLOW, POLICY_SCOPES, type PolicyScope, b20Abi, chainlinkAbi, policyRegistryAbi } from "./b20";
import { costPercent, rawForUsd } from "./math";

const RPC_URL = process.env.RPC_URL ?? "https://base-rpc.publicnode.com";
const LOOKBACK = BigInt(process.env.LOOKBACK_BLOCKS ?? 20_000);
const CHUNK = BigInt(process.env.LOG_CHUNK ?? 1_000);
const LOG_DELAY_MS = Number(process.env.LOG_DELAY_MS ?? 300);
const ZEROX_API_KEY = process.env.ZEROX_API_KEY;
const USDC: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const QUOTE_SIZES_USD = [1, 5, 20];
const MAX_CANDIDATES = 25;

type Status = "PASS" | "FAIL" | "WARN" | "UNKNOWN";

interface TokenReport {
  ticker: string;
  address: Address;
  basics: Record<string, string>;
  policies: Record<PolicyScope, { policyId: string; freshWalletAllowed?: boolean; contractAllowed?: boolean }>;
  paused: string;
  logs: { status: Status; blocksScanned: string; transfers: number; uniqueAccounts: number; error?: string };
  price: { status: Status; usd?: string; ageMinutes?: number; error?: string };
  oneDollarRaw?: string;
  simulations: Record<string, { status: Status; detail: string }>;
  quotes: Array<{ usd: number; status: Status; costPercent?: number; detail: string }>;
  verdict: { check1: Status; check2: Status; check3: Status };
}

const client = createPublicClient({ chain: base, transport: http(RPC_URL, { retryCount: 3, retryDelay: 500 }) });
type BaseClient = typeof client;

function freshAddress(): Address {
  return getAddress(`0x${randomBytes(20).toString("hex")}`);
}

function errorText(err: unknown): string {
  if (err instanceof BaseError) return err.shortMessage + (err.details ? ` (${err.details})` : "");
  return err instanceof Error ? err.message : String(err);
}

async function read<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

async function basics(c: BaseClient, token: Address) {
  const call = <F extends "name" | "symbol" | "decimals" | "totalSupply" | "uiMultiplier" | "newUIMultiplier" | "effectiveAt" | "pausedFeatures">(
    functionName: F,
  ) => read(() => c.readContract({ address: token, abi: b20Abi, functionName } as never) as Promise<unknown>);
  const [code, name, symbol, decimals, totalSupply, mult, newMult, effectiveAt, paused] = await Promise.all([
    read(() => c.getCode({ address: token })),
    call("name"),
    call("symbol"),
    call("decimals"),
    call("totalSupply"),
    call("uiMultiplier"),
    call("newUIMultiplier"),
    call("effectiveAt"),
    call("pausedFeatures"),
  ]);
  return { code, name, symbol, decimals, totalSupply, mult, newMult, effectiveAt, paused };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries rate-limit errors with backoff; halves the block range when the RPC refuses it. */
async function getLogsAdaptive(c: BaseClient, token: Address, fromBlock: bigint, toBlock: bigint): Promise<unknown[]> {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await c.getLogs({
        address: token,
        event: b20Abi.find((x) => x.type === "event" && x.name === "Transfer") as never,
        fromBlock,
        toBlock,
      });
    } catch (err) {
      const text = errorText(err).toLowerCase();
      if (/range|too many|exceed|10000|block limit/.test(text) && toBlock > fromBlock) {
        const mid = fromBlock + (toBlock - fromBlock) / 2n;
        const left = await getLogsAdaptive(c, token, fromBlock, mid);
        const right = await getLogsAdaptive(c, token, mid + 1n, toBlock);
        return [...left, ...right];
      }
      if (/limit|429|rate|timeout|timed out/.test(text)) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw err;
    }
  }
  throw new Error("eth_getLogs kept hitting the RPC rate limit; use a paid RPC_URL or lower LOOKBACK_BLOCKS");
}

async function scanLogs(c: BaseClient, token: Address) {
  const head = await c.getBlockNumber();
  const from = head > LOOKBACK ? head - LOOKBACK : 0n;
  const accounts = new Set<Address>();
  let transfers = 0;
  for (let start = from; start <= head; start += CHUNK) {
    const end = start + CHUNK - 1n > head ? head : start + CHUNK - 1n;
    const logs = await getLogsAdaptive(c, token, start, end);
    for (const log of logs as Array<{ args: { from?: Address; to?: Address } }>) {
      transfers++;
      if (log.args.from) accounts.add(getAddress(log.args.from));
      if (log.args.to) accounts.add(getAddress(log.args.to));
    }
    await sleep(LOG_DELAY_MS);
  }
  accounts.delete("0x0000000000000000000000000000000000000000");
  return { head, from, transfers, accounts: [...accounts] };
}

/** Finds an EOA and a contract that currently hold the token, among accounts seen in recent logs. */
async function findHolders(c: BaseClient, token: Address, accounts: Address[]) {
  let eoa: { address: Address; balance: bigint } | undefined;
  let contract: { address: Address; balance: bigint } | undefined;
  for (const address of accounts.slice(0, MAX_CANDIDATES * 4)) {
    if (eoa && contract) break;
    const [bal, code] = await Promise.all([
      c.readContract({ address: token, abi: b20Abi, functionName: "balanceOf", args: [address] }),
      c.getCode({ address }),
    ]);
    await sleep(100);
    if (bal === 0n) continue;
    const isContract = !!code && code !== "0x";
    // EIP-7702 delegated EOAs have code starting 0xef0100; treat them as EOAs.
    const delegated = !!code && code.startsWith("0xef0100");
    if ((!isContract || delegated) && !eoa) eoa = { address, balance: bal };
    if (isContract && !delegated && !contract) contract = { address, balance: bal };
  }
  return { eoa, contract };
}

async function simulateTransfer(c: BaseClient, token: Address, from: Address, to: Address) {
  try {
    await c.call({
      account: from,
      to: token,
      data: encodeFunctionData({ abi: b20Abi, functionName: "transfer", args: [to, 1n] }),
    });
    return { status: "PASS" as Status, detail: `${short(from)} -> ${short(to)}: succeeds` };
  } catch (err) {
    return { status: "FAIL" as Status, detail: `${short(from)} -> ${short(to)}: reverts: ${errorText(err)}` };
  }
}

async function quote0x(token: StockToken, usd: number) {
  const params = new URLSearchParams({
    chainId: "8453",
    sellToken: USDC,
    buyToken: token.address,
    sellAmount: String(usd * 1_000_000),
  });
  const res = await fetch(`https://api.0x.org/swap/permit2/price?${params}`, {
    headers: { "0x-api-key": ZEROX_API_KEY!, "0x-version": "v2" },
  });
  const body = (await res.json()) as { buyAmount?: string; liquidityAvailable?: boolean; message?: string; name?: string };
  if (!res.ok) throw new Error(`${res.status} ${body.name ?? ""} ${body.message ?? ""}`.trim());
  if (body.liquidityAvailable === false || !body.buyAmount) throw new Error("no liquidity");
  return BigInt(body.buyAmount);
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

async function checkToken(token: StockToken): Promise<TokenReport> {
  const address = getAddress(token.address);
  const report: TokenReport = {
    ticker: token.ticker,
    address,
    basics: {},
    policies: {} as TokenReport["policies"],
    paused: "unknown",
    logs: { status: "UNKNOWN", blocksScanned: "0", transfers: 0, uniqueAccounts: 0 },
    price: { status: "UNKNOWN" },
    simulations: {},
    quotes: [],
    verdict: { check1: "UNKNOWN", check2: "UNKNOWN", check3: "UNKNOWN" },
  };

  // ── Basics and multiplier (check 3) ──────────────────────────────────────────
  const b = await basics(client, address);
  const show = (r: { ok: true; value: unknown } | { ok: false; error: string }) =>
    r.ok ? String(r.value) : `ERROR: ${r.error}`;
  report.basics = {
    code: b.code.ok ? (b.code.value && b.code.value !== "0x" ? `${(b.code.value.length - 2) / 2} bytes` : "none (precompile)") : `ERROR: ${b.code.error}`,
    name: show(b.name),
    symbol: show(b.symbol),
    decimals: show(b.decimals),
    totalSupply: show(b.totalSupply),
    uiMultiplier: show(b.mult),
    newUIMultiplier: show(b.newMult),
    effectiveAt: show(b.effectiveAt),
  };
  report.paused = b.paused.ok ? JSON.stringify((b.paused.value as number[]).map(Number)) : `ERROR: ${b.paused.error}`;
  const decimals = b.decimals.ok ? Number(b.decimals.value) : undefined;
  const multiplier = b.mult.ok ? (b.mult.value as bigint) : undefined;
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (b.effectiveAt.ok && (b.effectiveAt.value as bigint) > now) {
    report.basics.pendingMultiplierChange = `yes, to ${show(b.newMult)} at ${new Date(Number(b.effectiveAt.value) * 1000).toISOString()}`;
  }

  // ── Policies (check 2) ───────────────────────────────────────────────────────
  const probeFresh = freshAddress();
  for (const scope of Object.keys(POLICY_SCOPES) as PolicyScope[]) {
    const id = await read(() =>
      client.readContract({ address, abi: b20Abi, functionName: "policyId", args: [POLICY_SCOPES[scope]] }),
    );
    if (!id.ok) {
      report.policies[scope] = { policyId: `ERROR: ${id.error}` };
      continue;
    }
    const entry: TokenReport["policies"][PolicyScope] = { policyId: id.value.toString() };
    if (id.value !== ALWAYS_ALLOW) {
      const [fresh, contract] = await Promise.all([
        read(() => client.readContract({ address: B20_POLICY_REGISTRY, abi: policyRegistryAbi, functionName: "isAuthorized", args: [id.value, probeFresh] })),
        read(() => client.readContract({ address: B20_POLICY_REGISTRY, abi: policyRegistryAbi, functionName: "isAuthorized", args: [id.value, USDC] })),
      ]);
      if (fresh.ok) entry.freshWalletAllowed = fresh.value;
      if (contract.ok) entry.contractAllowed = contract.value;
    }
    report.policies[scope] = entry;
  }

  // ── Logs (check 3) ───────────────────────────────────────────────────────────
  let accounts: Address[] = [];
  try {
    const scan = await scanLogs(client, address);
    accounts = scan.accounts;
    report.logs = {
      status: "PASS",
      blocksScanned: `${scan.from}..${scan.head}`,
      transfers: scan.transfers,
      uniqueAccounts: scan.accounts.length,
    };
  } catch (err) {
    report.logs = { status: "FAIL", blocksScanned: "0", transfers: 0, uniqueAccounts: 0, error: errorText(err) };
  }

  // ── Price and $1 (checks 1 and 3) ────────────────────────────────────────────
  let price: bigint | undefined;
  try {
    const [round, feedDecimals] = await Promise.all([
      client.readContract({ address: getAddress(token.chainlinkFeed), abi: chainlinkAbi, functionName: "latestRoundData" }),
      client.readContract({ address: getAddress(token.chainlinkFeed), abi: chainlinkAbi, functionName: "decimals" }),
    ]);
    price = round[1];
    const ageMinutes = Math.round((Date.now() / 1000 - Number(round[3])) / 60);
    report.price = {
      status: Number(feedDecimals) === CHAINLINK_FEED_DECIMALS && price > 0n ? (ageMinutes > 60 * 72 ? "WARN" : "PASS") : "WARN",
      usd: formatUnits(price, Number(feedDecimals)),
      ageMinutes,
    };
  } catch (err) {
    report.price = { status: "FAIL", error: errorText(err) };
  }
  if (decimals !== undefined && multiplier !== undefined && price !== undefined) {
    report.oneDollarRaw = rawForUsd(1_000_000n, decimals, multiplier, price, CHAINLINK_FEED_DECIMALS)?.toString();
  }

  // ── Simulated transfers (check 2) ────────────────────────────────────────────
  if (accounts.length > 0) {
    const holders = await findHolders(client, address, accounts);
    if (holders.eoa) {
      report.simulations.walletToFreshWallet = await simulateTransfer(client, address, holders.eoa.address, freshAddress());
      report.simulations.walletToContract = await simulateTransfer(client, address, holders.eoa.address, USDC);
    } else {
      report.simulations.walletToFreshWallet = { status: "UNKNOWN", detail: "no wallet holder found in the scanned logs" };
    }
    if (holders.contract) {
      report.simulations.contractToFreshWallet = await simulateTransfer(client, address, holders.contract.address, freshAddress());
    } else {
      report.simulations.contractToFreshWallet = { status: "UNKNOWN", detail: "no contract holder found in the scanned logs" };
    }
  } else {
    report.simulations.walletToFreshWallet = { status: "UNKNOWN", detail: "no transfers in the scanned blocks; raise LOOKBACK_BLOCKS" };
  }

  // ── 0x quotes (check 1) ──────────────────────────────────────────────────────
  if (ZEROX_API_KEY && decimals !== undefined && multiplier !== undefined && price !== undefined) {
    for (const usd of QUOTE_SIZES_USD) {
      try {
        const received = await quote0x(token, usd);
        const fair = rawForUsd(BigInt(usd) * 1_000_000n, decimals, multiplier, price, CHAINLINK_FEED_DECIMALS)!;
        const cost = costPercent(BigInt(usd) * 1_000_000n, received, fair);
        report.quotes.push({
          usd,
          status: cost <= 3 ? "PASS" : cost <= 8 ? "WARN" : "FAIL",
          costPercent: Math.round(cost * 100) / 100,
          detail: `${formatUnits(received, decimals)} ${token.symbol} for $${usd}`,
        });
      } catch (err) {
        report.quotes.push({ usd, status: "FAIL", detail: errorText(err) });
      }
    }
  }

  // ── Verdicts ─────────────────────────────────────────────────────────────────
  const policyBlocks = Object.values(report.policies).some(
    (p) => p.policyId.startsWith("ERROR") || p.freshWalletAllowed === false || p.contractAllowed === false,
  );
  const sims = Object.values(report.simulations);
  report.verdict.check2 = sims.some((s) => s.status === "FAIL") || policyBlocks
    ? "FAIL"
    : sims.some((s) => s.status === "UNKNOWN") || b.paused.ok === false
      ? "UNKNOWN"
      : (b.paused.value as number[]).length > 0
        ? "WARN"
        : "PASS";
  const readsOk = b.decimals.ok && b.mult.ok && b.totalSupply.ok;
  report.verdict.check3 = report.logs.status === "PASS" && readsOk ? (report.logs.transfers > 0 ? "PASS" : "WARN") : "FAIL";
  report.verdict.check1 = report.quotes.length === 0
    ? "UNKNOWN"
    : report.quotes.find((q) => q.usd === 1)?.status ?? "UNKNOWN";
  return report;
}

function printReport(r: TokenReport) {
  console.log(`\n━━ ${r.ticker} (${r.address}) ━━`);
  for (const [k, v] of Object.entries(r.basics)) console.log(`  ${k.padEnd(24)} ${v}`);
  console.log(`  ${"pausedFeatures".padEnd(24)} ${r.paused}`);
  for (const [scope, p] of Object.entries(r.policies)) {
    const extra = p.freshWalletAllowed === undefined ? "" : ` freshWallet=${p.freshWalletAllowed} contract=${p.contractAllowed}`;
    console.log(`  ${scope.padEnd(24)} policyId=${p.policyId}${extra}`);
  }
  console.log(`  ${"logs".padEnd(24)} ${r.logs.status} ${r.logs.transfers} transfers, ${r.logs.uniqueAccounts} accounts, blocks ${r.logs.blocksScanned}${r.logs.error ? ` ERROR: ${r.logs.error}` : ""}`);
  console.log(`  ${"price".padEnd(24)} ${r.price.status} $${r.price.usd ?? "?"} (${r.price.ageMinutes ?? "?"} min old)${r.price.error ? ` ERROR: ${r.price.error}` : ""}`);
  if (r.oneDollarRaw) console.log(`  ${"$1 in raw units".padEnd(24)} ${r.oneDollarRaw}`);
  for (const [k, s] of Object.entries(r.simulations)) console.log(`  ${k.padEnd(24)} ${s.status} ${s.detail}`);
  for (const q of r.quotes) console.log(`  ${`0x quote $${q.usd}`.padEnd(24)} ${q.status} ${q.costPercent ?? ""}% ${q.detail}`);
  console.log(`  verdict: check1=${r.verdict.check1} check2=${r.verdict.check2} check3=${r.verdict.check3}`);
}

async function main() {
  const wanted = process.env.TICKERS?.split(",").map((t) => t.trim().toUpperCase());
  const tokens = STOCK_TOKENS.filter((t) => !wanted || wanted.includes(t.ticker));
  const chainId = await client.getChainId();
  if (chainId !== 8453) throw new Error(`RPC is on chain ${chainId}, expected Base mainnet (8453)`);
  console.log(`Ticker Tribes kill checks · Base mainnet · ${new Date().toISOString()}`);
  console.log(`RPC ${new URL(RPC_URL).host} · lookback ${LOOKBACK} blocks · 0x quotes ${ZEROX_API_KEY ? "on" : "off (set ZEROX_API_KEY)"}`);

  const reports: TokenReport[] = [];
  for (const token of tokens) {
    const r = await checkToken(token);
    printReport(r);
    reports.push(r);
  }

  console.log("\n━━ Summary ━━");
  console.log("ticker  check1(buy cost)  check2(transfers)  check3(indexing)");
  for (const r of reports) {
    console.log(`${r.ticker.padEnd(8)}${r.verdict.check1.padEnd(18)}${r.verdict.check2.padEnd(19)}${r.verdict.check3}`);
  }
  console.log("\nCheck 1 still needs a real $5 buy from your own wallet. Check 4 (organizers) and 5 (batched buy-and-enlist) are manual.");

  const out = "kill-check-report.json";
  writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), rpcHost: new URL(RPC_URL).host, reports }, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  console.log(`Full report written to ${out}`);
}

main().catch((err) => {
  console.error(errorText(err));
  process.exit(1);
});
