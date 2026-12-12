"use client";

/**
 * Deploys TribeRegistry from the connected wallet and adds the ten armies: the browser version of
 * tools/deploy/src/registry.ts. The wallet (Rabby, MetaMask, Coinbase) signs every transaction itself; no key
 * reaches this page. The connected wallet becomes the registry owner.
 *
 * 1. Check: simulates the deploy and all ten addTribe calls on current Base state (eth_simulateV1) and shows the
 *    address the registry will get, the gas and the wallet's balance. Nothing is sent.
 * 2. Deploy: sends the deploy, then addTribe for each army, waiting two confirmations each. Progress is kept in
 *    this browser, so a closed tab or a rejected signature resumes at the next army instead of deploying again.
 */
import { FOUNDING_STOCKS, tribeRegistryAbi } from "@ticker-tribes/shared";
import { useCallback, useEffect, useState } from "react";
import {
  createPublicClient,
  encodeDeployData,
  formatEther,
  getContractAddress,
  http,
  parseEther,
  stringToHex,
  type Address,
  type Hash,
} from "viem";
import { base } from "viem/chains";
import { useAccount, useConfig, useSwitchChain } from "wagmi";
import { getWalletClient } from "wagmi/actions";

import { ConnectButton } from "@/components/ConnectButton";
import { tribeRegistryBytecode } from "@/lib/contracts/tribeRegistryBytecode";

// mainnet.base.org refuses some reads; publicnode answers eth_simulateV1. Override with a keyed RPC if you have one.
const RPC = process.env.NEXT_PUBLIC_DEPLOY_RPC_URL ?? "https://base-rpc.publicnode.com";
const client = createPublicClient({ chain: base, transport: http(RPC) });

const ARMIES = FOUNDING_STOCKS.map((t) => [stringToHex(t.ticker, { size: 8 }), t.address as Address, t.chainlinkFeed as Address] as const);

type Saved = { registry: Address; deployBlock: number; deployTx: Hash };
type Plan = { nonce: number; registry: Address; balance: bigint; gas: bigint; cost: bigint; block: bigint };
type Line = { what: string; hash?: Hash; state: "wallet" | "pending" | "done" | "failed" };

const storageKey = (deployer: Address) => `tickertribes:deploy:v1:${deployer.toLowerCase()}`;
function loadSaved(deployer: Address): Saved | null {
  try {
    const raw = localStorage.getItem(storageKey(deployer));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}
function save(deployer: Address, s: Saved | null) {
  try {
    if (s) localStorage.setItem(storageKey(deployer), JSON.stringify(s));
    else localStorage.removeItem(storageKey(deployer));
  } catch {
    // progress then lives only in this tab
  }
}

const message = (e: unknown) => {
  const m = e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : String(e);
  return /reject|denied|cancel/i.test(m) ? "The wallet request was rejected. Nothing more was sent; press the button to continue." : m;
};

async function simulate(deployer: Address): Promise<Plan> {
  if ((await client.getChainId()) !== base.id) throw new Error("The RPC is not Base mainnet");
  const nonce = await client.getTransactionCount({ address: deployer });
  const registry = getContractAddress({ from: deployer, nonce: BigInt(nonce) });
  const data = encodeDeployData({ abi: tribeRegistryAbi, bytecode: tribeRegistryBytecode, args: [deployer] });
  const [balance, block, fees] = await Promise.all([client.getBalance({ address: deployer }), client.getBlockNumber(), client.estimateFeesPerGas()]);
  const blocks = await client.simulateBlocks({
    blocks: [
      {
        // lends the wallet gas money inside the simulation only, so the check works before it is funded
        stateOverrides: [{ address: deployer, balance: parseEther("1") }],
        calls: [
          { from: deployer, data },
          ...ARMIES.map((a) => ({ from: deployer, to: registry, abi: tribeRegistryAbi, functionName: "addTribe", args: a })),
          { from: deployer, to: registry, abi: tribeRegistryAbi, functionName: "tribeCount" },
        ] as never,
      },
    ],
  });
  type Result = { status: string; result?: unknown; gasUsed: bigint; error?: { message?: string } };
  const results = (blocks[0] as unknown as { calls: Result[] }).calls;
  const names = ["deploy", ...FOUNDING_STOCKS.map((t) => `addTribe ${t.ticker}`), "tribeCount"];
  const bad = results.findIndex((r) => r.status !== "success");
  if (bad >= 0) throw new Error(`Simulation failed at ${names[bad]}: ${results[bad]!.error?.message ?? "reverted"}`);
  if (Number(results[11]!.result) !== 10) throw new Error(`Simulation ended with ${String(results[11]!.result)} armies, not 10`);
  const gas = results.slice(0, 11).reduce((a, r) => a + r.gasUsed, 0n);
  // L2 execution fee with 2x headroom; the L1 data fee is extra and small
  return { nonce, registry, balance, gas, cost: gas * fees.maxFeePerGas * 2n, block };
}

export function DeployRegistry() {
  const { address, isConnected, chainId } = useAccount();
  const config = useConfig();
  const { switchChainAsync } = useSwitchChain();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    if (!address) return;
    setError(null);
    setBusy("Checking on Base…");
    try {
      const s = loadSaved(address);
      setSaved(s);
      if (s) {
        const [n, owner] = await Promise.all([
          client.readContract({ address: s.registry, abi: tribeRegistryAbi, functionName: "tribeCount" }),
          client.readContract({ address: s.registry, abi: tribeRegistryAbi, functionName: "owner" }),
        ]);
        if ((owner as string).toLowerCase() !== address.toLowerCase()) throw new Error(`The saved registry ${s.registry} is owned by ${owner}, not this wallet.`);
        setCount(Number(n));
        setPlan(null);
      } else {
        setCount(null);
        setPlan(await simulate(address));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }, [address]);

  useEffect(() => {
    setLines([]);
    void refresh();
  }, [refresh]);

  const push = (l: Line) => setLines((ls) => [...ls.filter((x) => x.what !== l.what), l]);
  const confirm = async (what: string, send: () => Promise<Hash>) => {
    push({ what, state: "wallet" });
    const hash = await send().catch((e) => {
      push({ what, state: "failed" });
      throw e;
    });
    push({ what, hash, state: "pending" });
    const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2 });
    if (receipt.status !== "success") {
      push({ what, hash, state: "failed" });
      throw new Error(`${what} failed onchain: ${hash}`);
    }
    push({ what, hash, state: "done" });
    return receipt;
  };

  async function run() {
    if (!address) return;
    setError(null);
    try {
      if (chainId !== base.id) {
        setBusy("Switch your wallet to Base");
        await switchChainAsync({ chainId: base.id });
      }
      const wallet = await getWalletClient(config, { chainId: base.id, account: address });
      let s = saved;
      let n = count ?? 0;
      if (!s) {
        if (plan && plan.balance < plan.cost) throw new Error(`This wallet has ${formatEther(plan.balance)} ETH on Base; it needs about ${formatEther(plan.cost)}.`);
        setBusy("Confirm the deploy in your wallet");
        const data = encodeDeployData({ abi: tribeRegistryAbi, bytecode: tribeRegistryBytecode, args: [address] });
        const receipt = await confirm("Deploy TribeRegistry", () => wallet.sendTransaction({ account: address, chain: base, data }));
        if (!receipt.contractAddress) throw new Error("The deploy receipt has no contract address");
        s = { registry: receipt.contractAddress, deployBlock: Number(receipt.blockNumber), deployTx: receipt.transactionHash };
        save(address, s);
        setSaved(s);
        n = 0;
        setCount(0);
      }
      for (let i = n; i < ARMIES.length; i++) {
        const t = FOUNDING_STOCKS[i]!.ticker;
        setBusy(`Confirm army ${i + 1} of 10 (${t}) in your wallet`);
        await confirm(`Add ${t} Army`, () =>
          wallet.writeContract({ account: address, chain: base, address: s!.registry, abi: tribeRegistryAbi, functionName: "addTribe", args: ARMIES[i]! }),
        );
        setCount(i + 1);
      }
      const total = Number(await client.readContract({ address: s.registry, abi: tribeRegistryAbi, functionName: "tribeCount" }));
      setCount(total);
      if (total < ARMIES.length) throw new Error(`The registry has only ${total} armies.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  const done = saved && count !== null && count >= ARMIES.length;
  const record = saved && address ? { chainId: 8453, registry: saved.registry, deployBlock: saved.deployBlock, deployer: address, pendingOwner: null, deployTx: saved.deployTx } : null;
  const envText = saved
    ? `# Indexer (Railway)\nREGISTRY_ADDRESS=${saved.registry}\nREGISTRY_START_BLOCK=${saved.deployBlock}\n\n# Web (Vercel)\nNEXT_PUBLIC_REGISTRY_ADDRESS=${saved.registry}\n\n# deployments.base.json (public; commit it)\n${JSON.stringify(record, null, 2)}`
    : "";

  const panel = "rounded-3xl bg-base-gray p-6 sm:p-8";
  const soft = "rounded-2xl bg-base-card";
  const primary =
    "inline-flex h-12 items-center justify-center rounded-full bg-base-blue px-6 font-semibold text-on-accent transition-transform active:scale-[0.98] disabled:opacity-40";

  return (
    <>
      <section className="acct-hero">
        <div className="mx-auto w-full max-w-[1264px] px-5 pb-10 pt-14 sm:px-8 lg:pt-20">
          <p className="text-sm text-gray-400">Team only · not linked from the site</p>
          <h1 className="mt-4 text-[clamp(36px,4.6vw,64px)] font-bold leading-[1.04] tracking-[-0.045em] text-white">Deploy a new registry</h1>
          <a className="mt-4 inline-block underline underline-offset-4" href="/deploy/armies">Add armies to the existing Base registry instead</a>
          <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-gray-400">
            Your wallet deploys TribeRegistry on Base and adds the ten armies: 11 transactions, each signed in your wallet. The connected wallet becomes the
            owner. No private key leaves your wallet.
          </p>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-[1264px] gap-6 px-5 pb-24 pt-2 sm:px-8 lg:grid-cols-12">
        <div className={`${panel} space-y-6 self-start lg:col-span-7`}>
          {!isConnected || !address ? (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-[-0.03em]">Connect the deploy wallet</h2>
              <p className="text-gray-300">Rabby shows up as a browser wallet. Fund it with about 0.001 ETH on Base first.</p>
              <ConnectButton />
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-2xl font-bold tracking-[-0.03em]">{done ? "Deployed" : saved ? "Finish adding armies" : "Check, then deploy"}</h2>
                <span className="font-mono text-sm text-gray-400">Base · 8453</span>
              </div>

              <dl className={`${soft} divide-y divide-white/10 px-4 text-sm`}>
                <Row label="Wallet (owner)" value={address} />
                {saved ? (
                  <>
                    <Row label="Registry" value={saved.registry} href={`https://basescan.org/address/${saved.registry}`} />
                    <Row label="Deploy block" value={String(saved.deployBlock)} />
                    <Row label="Registered armies" value={count === null ? "…" : String(count)} />
                  </>
                ) : plan ? (
                  <>
                    <Row label="Registry will be at" value={plan.registry} />
                    <Row label="Wallet balance" value={`${formatEther(plan.balance)} ETH`} />
                    <Row label="Gas" value={`${plan.gas.toLocaleString()} in 11 transactions`} />
                    <Row label="Cost, at most about" value={`${formatEther(plan.cost)} ETH`} />
                    <Row label="Simulated at block" value={plan.block.toString()} />
                  </>
                ) : (
                  <Row label="Simulation" value={busy ?? "…"} />
                )}
              </dl>

              {plan && !saved && <p className="text-sm text-gray-300">All 11 calls succeed in a simulation on current Base state. Nothing has been sent.</p>}

              {lines.length > 0 && (
                <ol className="space-y-2 text-sm">
                  {lines.map((l) => (
                    <li key={l.what} className={`${soft} flex items-center justify-between gap-3 px-4 py-3`}>
                      <span>{l.what}</span>
                      <span className={l.state === "failed" ? "text-red-300" : l.state === "done" ? "text-green-300" : "text-gray-400"}>
                        {l.hash ? (
                          <a className="font-mono underline underline-offset-2" href={`https://basescan.org/tx/${l.hash}`} target="_blank" rel="noreferrer">
                            {l.hash.slice(0, 10)}…
                          </a>
                        ) : null}{" "}
                        {l.state === "wallet" ? "waiting for wallet" : l.state === "pending" ? "confirming" : l.state === "done" ? "confirmed" : "failed"}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {error && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-100" role="alert">
                  {error}
                </p>
              )}

              {!done && (
                <div className="flex flex-wrap gap-3">
                  <button type="button" className={primary} disabled={!!busy || (!plan && !saved)} onClick={run}>
                    {busy ?? (saved ? `Add the remaining ${10 - (count ?? 0)} armies` : "Deploy with my wallet")}
                  </button>
                  <button type="button" className="inline-flex h-12 items-center rounded-full bg-base-card px-5 font-semibold hover:bg-gray-700 disabled:opacity-40" disabled={!!busy} onClick={refresh}>
                    Check again
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-5">
          {saved ? (
            <div className={`${panel} space-y-4`}>
              <h2 className="text-2xl font-bold tracking-[-0.03em]">{done ? "Next: the indexer" : "Saved so far"}</h2>
              <p className="text-sm text-gray-300">These values are public. Put them in Railway and Vercel, and commit the JSON as deployments.base.json.</p>
              <pre className={`${soft} overflow-x-auto p-4 font-mono text-xs leading-relaxed`}>{envText}</pre>
              <button
                type="button"
                className="inline-flex h-11 items-center rounded-full bg-base-card px-5 font-semibold hover:bg-gray-700"
                onClick={() => navigator.clipboard?.writeText(envText).then(() => setCopied(true))}
              >
                {copied ? "Copied" : "Copy all"}
              </button>
            </div>
          ) : (
            <div className={`${panel} space-y-3`}>
              <h2 className="text-2xl font-bold tracking-[-0.03em]">What gets signed</h2>
              <ol className="space-y-2 text-sm text-gray-300">
                <li className={`${soft} p-4`}>1. Deploy TribeRegistry, owned by this wallet</li>
                <li className={`${soft} p-4`}>2–11. addTribe for {FOUNDING_STOCKS.map((t) => t.ticker).join(", ")}</li>
              </ol>
              <p className="text-xs text-gray-500">Check each request in Rabby before signing: Base network, no ETH value, and the registry address above for steps 2–11.</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Row({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
      <dt className="text-gray-400">{label}</dt>
      <dd className="break-all font-mono">
        {href ? (
          <a className="underline underline-offset-2" href={href} target="_blank" rel="noreferrer">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
