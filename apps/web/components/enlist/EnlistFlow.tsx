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
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useAccount, useCapabilities, useChainId, useConfig, useReadContracts, useSendCalls, useSwitchChain, useWriteContract } from "wagmi";
import { waitForCallsStatus, waitForTransactionReceipt } from "wagmi/actions";

import { ConnectButton } from "@/components/ConnectButton";
import { BUILDER_CODE_SUFFIX } from "@/lib/builder-code";
import { stockLogo } from "@/lib/stock-logos";

/** The company mark on a white tile, as on the site pages (lib/site/kit.ts stockMark). */
function Mark({ ticker, size }: { ticker: string; size: number }) {
  const l = stockLogo(ticker);
  return (
    <span
      aria-hidden="true"
      className="inline-grid flex-none place-items-center overflow-hidden bg-[#ffffff] shadow-[0_0_0_1px_rgba(10,11,13,0.08),0_6px_16px_-8px_rgba(0,0,0,0.5)]"
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
    >
      {l.src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={l.src} alt="" className={l.wide ? "h-[78%] w-[78%] object-contain" : "h-[62%] w-[62%] object-contain"} />
      ) : (
        <span className="font-mono font-semibold tracking-[-0.04em]" style={{ color: l.colour, fontSize: size * 0.27 }}>
          {ticker}
        </span>
      )}
    </span>
  );
}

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

export function EnlistFlow({ initialTicker, banner }: { initialTicker?: string; banner?: ReactNode }) {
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

  const panel = "rounded-[20px] border border-white/10 bg-base-gray p-6 sm:p-8";
  const soft = "rounded-xl bg-white/5";
  const ghostBtn = "inline-flex h-11 items-center rounded-lg border border-white/15 px-5 font-medium transition-colors hover:bg-white/5 active:scale-[0.97]";
  const steps = needsBuy
    ? [
        ["Approve", `USDC for exactly $${usd}`],
        ["Buy", `${token.symbol} through its Aerodrome pool, into your own wallet`],
        ["Enlist", `in the ${ticker} Army onchain; your streak starts at 00:00 UTC`],
      ]
    : [
        ["Hold", `$1 or more of ${token.symbol} in this wallet`],
        ["Enlist", `in the ${ticker} Army onchain`],
        ["Snapshot", "every day at 00:00 UTC adds a day to your streak"],
      ];

  return (
    <>
      <section className="acct-hero">
        <div className="mx-auto w-full max-w-[1440px] px-6 pb-14 pt-12 lg:px-20 lg:pb-20 lg:pt-16">
          {banner}
          <p className="text-sm text-[#b8c4ec]">
            <a className="underline decoration-[#ffffff4d] underline-offset-[3px] hover:text-[#ffffff]" href="/#armies">
              Armies
            </a>{" "}
            / Join
          </p>
          <div className="mt-4 flex items-center gap-5">
            <span className="hidden sm:inline-grid">
              <Mark ticker={ticker} size={84} />
            </span>
            <h1 className="text-[clamp(40px,5.4vw,76px)] font-medium leading-[1.02] tracking-[-0.04em] text-[#ffffff]">Join the {ticker} Army</h1>
          </div>
          <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-[#ffffffcc]">
            Hold $1 or more of {token.symbol} in your own wallet and you are a soldier. Ticker Tribes never holds your stock.
          </p>
          <div role="radiogroup" aria-label="Army" className="mt-8 grid grid-cols-5 gap-2 sm:flex sm:flex-wrap">
            {STOCK_TOKENS.map((t) => (
              <button
                key={t.ticker}
                type="button"
                role="radio"
                aria-checked={t.ticker === ticker}
                aria-label={t.ticker}
                onClick={() => setTicker(t.ticker)}
                disabled={!!busy}
                className={`flex h-12 items-center justify-center gap-2 rounded-xl px-2 font-mono text-sm font-medium backdrop-blur transition-all duration-200 hover:-translate-y-0.5 active:scale-95 sm:justify-start sm:pl-2 sm:pr-4 ${
                  t.ticker === ticker
                    ? "bg-[#ffffff] text-[#0a0b0d] shadow-[0_10px_30px_-10px_rgba(0,82,255,0.9)]"
                    : "border border-[#ffffff33] bg-[#ffffff12] text-[#ffffff] hover:bg-[#ffffff26]"
                }`}
              >
                <Mark ticker={t.ticker} size={30} />
                <span className="hidden sm:inline">{t.ticker}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-[1440px] gap-6 px-6 py-10 lg:grid-cols-12 lg:px-20 lg:py-14">
        <div className={`${panel} space-y-6 lg:col-span-7`}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-2xl font-medium tracking-[-0.03em]">{needsBuy ? "Buy and enlist" : "Enlist"}</h2>
            <span className="font-mono text-sm text-gray-400">{token.symbol}</span>
          </div>

          {!REGISTRY ? (
            <p className={`${soft} p-5 text-gray-200`}>
              Enlisting has not opened yet. The army registry is not deployed on Base. You can already hold the stock; your
              wallet enlists here once it opens.
            </p>
          ) : !isConnected ? (
            <div className="space-y-4">
              <p className="text-gray-300">Connect the wallet that holds, or will hold, the stock.</p>
              <ConnectButton />
            </div>
          ) : done ? (
            <div className="space-y-4 rounded-xl border border-base-blue/40 bg-base-blue/15 p-5" role="status">
              <p className="text-xl font-medium">You are in the {ticker} Army.</p>
              <p className="text-gray-200">Your hold streak starts at the next daily snapshot, just after 00:00 UTC.</p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a className="inline-flex h-11 items-center rounded-lg bg-base-blue px-5 font-medium text-on-accent transition-transform hover:translate-x-0.5 active:scale-[0.97]" href={`/army/${ticker}`}>
                  See the {ticker} Army
                </a>
                <a className={ghostBtn} href={`/soldier/${account?.toLowerCase()}`}>
                  Get your Shareholder Card
                </a>
                <button type="button" className={ghostBtn} onClick={() => navigator.clipboard?.writeText(`${location.origin}/army/${ticker}?ref=${account}`)}>
                  Copy your recruit link
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <dl className="grid grid-cols-2 gap-3">
                <div className={`${soft} p-5`}>
                  <dt className="text-sm text-gray-400">Your {token.symbol}</dt>
                  <dd className="mt-1 text-3xl font-medium tabular-nums tracking-[-0.03em]">{holding ? fmtUsd(heldValue) : "…"}</dd>
                </div>
                <div className={`${soft} p-5`}>
                  <dt className="text-sm text-gray-400">Your USDC</dt>
                  <dd className="mt-1 text-3xl font-medium tabular-nums tracking-[-0.03em]">{usdcBalance !== undefined ? fmtUsd(usdcBalance) : "…"}</dd>
                </div>
              </dl>

              {inOtherArmy && (
                <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-amber-100">
                  This wallet is in the {otherTicker} Army. Joining {ticker} is a public defection and your hold streak starts again.
                </p>
              )}
              {inThisArmy && !needsBuy && <p className={`${soft} p-4 text-gray-200`}>This wallet is already an active soldier of the {ticker} Army.</p>}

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
                        className={`h-12 rounded-lg text-base font-medium transition-all duration-200 active:scale-95 ${
                          a === usd ? "bg-white text-black" : "bg-white/5 text-gray-200 hover:bg-white/10"
                        }`}
                      >
                        ${a}
                      </button>
                    ))}
                  </div>
                  <dl className={`${soft} divide-y divide-white/10 px-4 text-sm`}>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">You get about</dt>
                      <dd className="font-mono tabular-nums">{expected > 0n ? `${fmtShares(expected, multiplier)} ${token.symbol}` : "…"}</dd>
                    </div>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">At least ({DEFAULT_SLIPPAGE_BPS / 100}% slippage limit)</dt>
                      <dd className="font-mono tabular-nums">{expected > 0n ? `${fmtShares(minRawOut, multiplier)} ${token.symbol}` : "…"}</dd>
                    </div>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">Pool fee</dt>
                      <dd className="font-mono tabular-nums">{fee !== undefined ? `${(fee / 10_000).toFixed(2)}%` : "…"}</dd>
                    </div>
                  </dl>
                  {shortUsdc && <p className="text-amber-200">This wallet has less than ${usd} of USDC on Base.</p>}
                </div>
              )}

              <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-200">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[#0052ff]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span>I am not a US person, and tokenized stocks are allowed where I live. This is not investment advice.</span>
              </label>

              {action && (
                <button
                  type="button"
                  onClick={run}
                  disabled={!plan || !confirmed || !!busy || shortUsdc || (needsBuy && expected === 0n)}
                  className="group h-14 w-full rounded-lg bg-[linear-gradient(180deg,#2a72ff_0%,#0052ff_55%,#0047e0_100%)] text-lg font-medium text-on-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_28px_-12px_rgba(0,82,255,0.9)] transition-all duration-200 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_0_0_6px_rgba(0,82,255,0.25)] active:scale-[0.98] disabled:opacity-40 disabled:hover:shadow-none"
                >
                  {busy ?? action}
                  {!busy && <span className="ml-2 inline-block transition-transform duration-200 group-hover:translate-x-1">→</span>}
                </button>
              )}
              {needsBuy && !busy && (
                <p className="text-xs text-gray-400">
                  {canBatch ? "Your wallet confirms the approval, the buy and the enlistment once." : "Your wallet confirms each step: the USDC approval, the buy, then the enlistment."} The USDC approval
                  is for exactly ${usd}.
                </p>
              )}
              {error && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-100" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-5">
          <div className={panel}>
            <h2 className="text-2xl font-medium tracking-[-0.03em]">What happens</h2>
            <ol className="mt-5 space-y-3">
              {steps.map(([head, text], i) => (
                <li key={head} className={`${soft} flex items-start gap-4 p-4`}>
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-base-blue font-mono text-sm font-medium text-on-accent">{i + 1}</span>
                  <span>
                    <b className="block font-medium">{head}</b>
                    <span className="text-sm text-gray-400">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className={`${panel} space-y-3`}>
            <h2 className="text-2xl font-medium tracking-[-0.03em]">Before you join</h2>
            <a className="flex items-center justify-between rounded-xl bg-white/5 p-4 transition-colors hover:bg-white/10" href={`/army/${ticker}`}>
              <span>See who is in the {ticker} Army</span>
              <span aria-hidden="true">→</span>
            </a>
            <a className="flex items-center justify-between rounded-xl bg-white/5 p-4 transition-colors hover:bg-white/10" href="/war">
              <span>Check the Weekend War standings</span>
              <span aria-hidden="true">→</span>
            </a>
            <a className="flex items-center justify-between rounded-xl bg-white/5 p-4 transition-colors hover:bg-white/10" href="/ranks">
              <span>How ranks are earned</span>
              <span aria-hidden="true">→</span>
            </a>
            <p className="pt-2 text-xs text-gray-500">Coinbase tokenized stocks are not available to US persons. Not investment advice.</p>
          </div>
        </aside>
      </div>
    </>
  );
}
