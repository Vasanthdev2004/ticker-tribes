"use client";

/**
 * Buy and enlist. The wallet's own stock decides everything: if it already holds $1 or more of the army's stock
 * the wallet only enlists; if not, it buys with USDC through the stock's Aerodrome pool and enlists.
 *
 * A wallet that can batch (a Base app or Coinbase smart wallet, EIP-5792) confirms approve + swap + enlist once.
 * Any other wallet confirms them one after another. The calls come from packages/shared/src/enlist.ts, the same
 * code `pnpm --filter kill-checks enlist` simulates against real Base. The stock always lands in the user's wallet.
 */
import {
  BASE_CHAIN_ID,
  BUY_AMOUNTS_USD,
  DEFAULT_SLIPPAGE_BPS,
  STOCK_TOKENS,
  USDC_BASE,
  WAR_PRICE_POOLS,
  enlistCalls,
  erc20Abi,
  poolQuoteAbi,
  quoteRawOut,
  referrerFrom,
  tokenByTicker,
  tribeRegistryAbi,
  uiMultiplierAbi,
  usdcUnits,
  withSlippage,
  type EnlistStep,
} from "@ticker-tribes/shared";
import { useEffect, useMemo, useState } from "react";
import { useAccount, useCapabilities, useChainId, useConfig, useReadContracts, useSendCalls, useSwitchChain, useWriteContract } from "wagmi";
import { waitForCallsStatus, waitForTransactionReceipt } from "wagmi/actions";

import { ConnectButton } from "@/components/ConnectButton";
import { BUILDER_CODE_SUFFIX } from "@/lib/builder-code";

type Address = `0x${string}`;
const REGISTRY = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS as Address | undefined;
const MIN_USD_MICROS = 1_000_000n;
const STEP_LABEL: Record<EnlistStep, string> = { approve: "Approve USDC", swap: "Buy the stock", enlist: "Enlist" };

const fmtUsd = (micros: bigint) => `$${(Number(micros) / 1e6).toFixed(2)}`;
const fmtShares = (raw: bigint, multiplier: bigint) => ((Number(raw) / 1e8) * (Number(multiplier) / 1e18)).toFixed(6);

function reason(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/user rejected|denied|rejected the request/i.test(text)) return "You cancelled in your wallet. Nothing was sent.";
  if (/HoldingTooSmall/.test(text)) return "The wallet holds less than $1 of this stock, so it cannot enlist yet.";
  if (/AlreadyInTribe/.test(text)) return "This wallet is already in this army.";
  if (/StalePrice|BadPrice/.test(text)) return "The price feed for this stock is not fresh right now. Try again later.";
  if (/Too little received|slippage|amountOutMinimum/i.test(text)) return "The price moved more than 1% while you confirmed. Nothing was bought. Try again.";
  return text.split("\n")[0]!.slice(0, 180);
}

export function EnlistFlow({ initialTicker }: { initialTicker?: string }) {
  const [ticker, setTicker] = useState(() => tokenByTicker((initialTicker ?? "").toUpperCase())?.ticker ?? STOCK_TOKENS[0]!.ticker);
  const [usd, setUsd] = useState<number>(BUY_AMOUNTS_USD[0]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const config = useConfig();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsAsync } = useSendCalls();
  const { data: capabilities } = useCapabilities({ query: { enabled: isConnected } });

  const token = tokenByTicker(ticker)!;
  const tribeId = STOCK_TOKENS.findIndex((t) => t.ticker === ticker) + 1;
  const pool = WAR_PRICE_POOLS.find((p) => p.ticker === ticker)!;
  const account = address as Address | undefined;

  const { data, refetch } = useReadContracts({
    allowFailure: true,
    query: { enabled: !!account, refetchInterval: 15_000 },
    contracts: [
      { chainId: BASE_CHAIN_ID, abi: poolQuoteAbi, address: pool.pool, functionName: "slot0" },
      { chainId: BASE_CHAIN_ID, abi: poolQuoteAbi, address: pool.pool, functionName: "fee" },
      { chainId: BASE_CHAIN_ID, abi: poolQuoteAbi, address: pool.pool, functionName: "tickSpacing" },
      { chainId: BASE_CHAIN_ID, abi: uiMultiplierAbi, address: token.address as Address, functionName: "uiMultiplier" },
      { chainId: BASE_CHAIN_ID, abi: erc20Abi, address: USDC_BASE as Address, functionName: "balanceOf", args: [account ?? "0x0000000000000000000000000000000000000000"] },
      ...(REGISTRY && account
        ? ([
            { chainId: BASE_CHAIN_ID, abi: tribeRegistryAbi, address: REGISTRY, functionName: "holdingOf", args: [account, tribeId] },
            { chainId: BASE_CHAIN_ID, abi: tribeRegistryAbi, address: REGISTRY, functionName: "memberOf", args: [account] },
          ] as const)
        : []),
    ] as never,
  }) as { data: { result?: unknown }[] | undefined; refetch: () => Promise<unknown> };

  const slot0 = data?.[0]?.result as readonly [bigint, ...unknown[]] | undefined;
  const fee = data?.[1]?.result as number | undefined;
  const tickSpacing = data?.[2]?.result as number | undefined;
  const multiplier = (data?.[3]?.result as bigint | undefined) ?? 10n ** 18n;
  const usdcBalance = data?.[4]?.result as bigint | undefined;
  const holding = data?.[5]?.result as readonly [bigint, bigint] | undefined;
  const member = data?.[6]?.result as { tribeId: number } | undefined;

  const heldValue = holding?.[1] ?? 0n;
  const inThisArmy = member?.tribeId === tribeId;
  const inOtherArmy = !!member && member.tribeId !== 0 && !inThisArmy;
  const otherTicker = inOtherArmy ? STOCK_TOKENS[member!.tribeId - 1]?.ticker : undefined;
  const needsBuy = heldValue < MIN_USD_MICROS;
  const usdcIn = usdcUnits(usd);
  const expected = slot0 && fee !== undefined ? quoteRawOut(usdcIn, slot0[0], fee, pool.stockIsToken1) : 0n;
  const minRawOut = withSlippage(expected);
  const shortUsdc = needsBuy && usdcBalance !== undefined && usdcBalance < usdcIn;

  // Reset the result when the army changes.
  useEffect(() => {
    setDone(false);
    setError(null);
  }, [ticker]);

  const plan = useMemo(() => {
    if (!REGISTRY || !account || tickSpacing === undefined) return null;
    let ref: string | null = null;
    try {
      ref = localStorage.getItem("tickertribes:ref");
    } catch {
      /* storage blocked: no referrer */
    }
    return {
      registry: REGISTRY,
      account,
      tribeId,
      referrer: referrerFrom(ref, account),
      buy:
        needsBuy && expected > 0n
          ? { token: token.address as Address, tickSpacing, usdcIn, minRawOut, deadline: BigInt(Math.floor(Date.now() / 1000) + 600) }
          : undefined,
      enlist: !inThisArmy,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, tribeId, tickSpacing, needsBuy, expected, usdcIn, minRawOut, inThisArmy, token.address]);

  const canBatch = useMemo(() => {
    const c = (capabilities as Record<number, { atomic?: { status?: string }; atomicBatch?: { supported?: boolean } }> | undefined)?.[BASE_CHAIN_ID];
    return c?.atomic?.status === "supported" || c?.atomic?.status === "ready" || c?.atomicBatch?.supported === true;
  }, [capabilities]);

  async function run() {
    if (!plan) return;
    setError(null);
    try {
      if (chainId !== BASE_CHAIN_ID) {
        setBusy("Switching to Base");
        await switchChainAsync({ chainId: BASE_CHAIN_ID });
      }
      const calls = enlistCalls({ ...plan, buy: plan.buy ? { ...plan.buy, deadline: BigInt(Math.floor(Date.now() / 1000) + 600) } : undefined });
      if (calls.length === 0) return;

      if (canBatch && calls.length > 1) {
        setBusy("Confirm once in your wallet");
        const { id } = await sendCallsAsync({
          chainId: BASE_CHAIN_ID,
          calls: calls.map(({ step: _step, address: to, ...call }) => ({ to, ...call })) as never,
          capabilities: { dataSuffix: { value: BUILDER_CODE_SUFFIX, optional: true } } as never,
        });
        setBusy("Waiting for Base");
        const result = await waitForCallsStatus(config, { id });
        if (result.status !== "success") throw new Error("The wallet reported that the batch did not go through. Nothing was enlisted.");
      } else {
        for (const [i, { step, ...call }] of calls.entries()) {
          setBusy(`${STEP_LABEL[step]} (${i + 1} of ${calls.length}): confirm in your wallet`);
          const hash = await writeContractAsync({ chainId: BASE_CHAIN_ID, ...call, dataSuffix: BUILDER_CODE_SUFFIX } as never);
          setBusy(`${STEP_LABEL[step]} (${i + 1} of ${calls.length}): waiting for Base`);
          const receipt = await waitForTransactionReceipt(config, { hash, chainId: BASE_CHAIN_ID });
          if (receipt.status !== "success") throw new Error(`${STEP_LABEL[step]} failed onchain. Later steps were not sent.`);
        }
      }
      setDone(true);
      await refetch();
    } catch (e) {
      setError(reason(e));
      await refetch();
    } finally {
      setBusy(null);
    }
  }

  const action = !needsBuy
    ? inThisArmy
      ? null
      : `${inOtherArmy ? `Defect to` : "Enlist in"} ${ticker} Army`
    : inThisArmy
      ? `Buy $${usd} of ${token.symbol}`
      : `Buy $${usd} and ${inOtherArmy ? "defect" : "enlist"}`;

  return (
    <div className="w-full max-w-xl mx-auto rounded-3xl border border-white/10 bg-base-card p-6 sm:p-8 text-left space-y-6">
      <div>
        <p className="text-sm text-gray-400">Join an army</p>
        <h1 className="text-3xl sm:text-4xl font-medium tracking-tight mt-1">{ticker} Army</h1>
        <p className="text-gray-300 mt-2">
          Hold $1 or more of {token.symbol} in your own wallet. The stock is never held by Ticker Tribes.
        </p>
      </div>

      <div>
        <label htmlFor="army" className="block text-sm text-gray-400 mb-2">
          Army
        </label>
        <div id="army" role="radiogroup" aria-label="Army" className="grid grid-cols-5 gap-2">
          {STOCK_TOKENS.map((t) => (
            <button
              key={t.ticker}
              type="button"
              role="radio"
              aria-checked={t.ticker === ticker}
              onClick={() => setTicker(t.ticker)}
              disabled={!!busy}
              className={`h-11 rounded-full font-mono text-sm transition-all duration-200 active:scale-95 ${
                t.ticker === ticker ? "bg-base-blue text-on-accent shadow-[0_0_0_4px_rgba(0,82,255,0.25)]" : "bg-white/5 text-gray-200 hover:bg-white/10"
              }`}
            >
              {t.ticker}
            </button>
          ))}
        </div>
      </div>

      {!REGISTRY ? (
        <p className="rounded-2xl bg-white/5 p-4 text-gray-200">
          Enlisting has not opened yet. The army registry is not deployed on Base. You can already hold the stock; your
          wallet enlists here once it opens.
        </p>
      ) : !isConnected ? (
        <div className="space-y-3">
          <p className="text-gray-300">Connect the wallet that holds, or will hold, the stock.</p>
          <ConnectButton />
        </div>
      ) : done ? (
        <div className="rounded-2xl bg-base-blue/15 border border-base-blue/40 p-5 space-y-3" role="status">
          <p className="text-xl font-medium">You are in the {ticker} Army.</p>
          <p className="text-gray-200">Your hold streak starts at the next daily snapshot, just after 00:00 UTC.</p>
          <div className="flex flex-wrap gap-3 pt-1">
            <a className="inline-flex h-11 items-center rounded-full bg-base-blue px-6 font-medium text-on-accent transition-transform hover:translate-x-0.5 active:scale-95" href={`/army/${ticker}`}>
              See the {ticker} Army
            </a>
            <a className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 font-medium transition-colors hover:bg-white/15 active:scale-95" href={`/soldier/${account?.toLowerCase()}`}>
              Get your Shareholder Card
            </a>
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 font-medium transition-colors hover:bg-white/15 active:scale-95"
              onClick={() => navigator.clipboard?.writeText(`${location.origin}/army/${ticker}?ref=${account}`)}
            >
              Copy your recruit link
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-white/5 p-4">
              <dt className="text-gray-400">Your {token.symbol}</dt>
              <dd className="mt-1 text-lg tabular-nums">{holding ? fmtUsd(heldValue) : "…"}</dd>
            </div>
            <div className="rounded-2xl bg-white/5 p-4">
              <dt className="text-gray-400">Your USDC</dt>
              <dd className="mt-1 text-lg tabular-nums">{usdcBalance !== undefined ? fmtUsd(usdcBalance) : "…"}</dd>
            </div>
          </dl>

          {inOtherArmy && (
            <p className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-4 text-amber-100">
              This wallet is in the {otherTicker} Army. Joining {ticker} is a public defection and your hold streak starts again.
            </p>
          )}
          {inThisArmy && !needsBuy && <p className="rounded-2xl bg-white/5 p-4 text-gray-200">This wallet is already an active soldier of the {ticker} Army.</p>}

          {needsBuy && (
            <div className="space-y-3">
              <p className="text-sm text-gray-400">Buy with USDC</p>
              <div role="radiogroup" aria-label="Amount" className="grid grid-cols-3 gap-2">
                {BUY_AMOUNTS_USD.map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={a === usd}
                    onClick={() => setUsd(a)}
                    disabled={!!busy}
                    className={`h-12 rounded-full text-base font-medium transition-all duration-200 active:scale-95 ${
                      a === usd ? "bg-white text-black" : "bg-white/5 text-gray-200 hover:bg-white/10"
                    }`}
                  >
                    ${a}
                  </button>
                ))}
              </div>
              <dl className="text-sm divide-y divide-white/10 rounded-2xl bg-white/5 px-4">
                <div className="flex justify-between py-3">
                  <dt className="text-gray-400">You get about</dt>
                  <dd className="tabular-nums">{expected > 0n ? `${fmtShares(expected, multiplier)} ${token.symbol}` : "…"}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-gray-400">At least ({DEFAULT_SLIPPAGE_BPS / 100}% slippage limit)</dt>
                  <dd className="tabular-nums">{expected > 0n ? `${fmtShares(minRawOut, multiplier)} ${token.symbol}` : "…"}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-gray-400">Pool fee</dt>
                  <dd className="tabular-nums">{fee !== undefined ? `${(fee / 10_000).toFixed(2)}%` : "…"}</dd>
                </div>
              </dl>
              {shortUsdc && <p className="text-amber-200">This wallet has less than ${usd} of USDC on Base.</p>}
            </div>
          )}

          <label className="flex items-start gap-3 text-sm text-gray-200 cursor-pointer">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[#0052ff]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>I am not a US person, and tokenized stocks are allowed where I live. This is not investment advice.</span>
          </label>

          {action && (
            <button
              type="button"
              onClick={run}
              disabled={!plan || !confirmed || !!busy || shortUsdc || (needsBuy && expected === 0n)}
              className="group w-full h-14 rounded-full bg-base-blue text-on-accent text-lg font-medium transition-all duration-200 hover:shadow-[0_0_0_6px_rgba(0,82,255,0.25)] active:scale-[0.98] disabled:opacity-40 disabled:hover:shadow-none"
            >
              {busy ?? action}
              {!busy && <span className="inline-block ml-2 transition-transform duration-200 group-hover:translate-x-1">→</span>}
            </button>
          )}
          {needsBuy && !busy && (
            <p className="text-xs text-gray-400">
              {canBatch ? "Your wallet confirms the approval, the buy and the enlistment once." : "Your wallet confirms each step: the USDC approval, the buy, then the enlistment."} The USDC approval
              is for exactly ${usd}.
            </p>
          )}
          {error && (
            <p className="rounded-2xl bg-red-500/10 border border-red-500/30 p-4 text-red-100" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
