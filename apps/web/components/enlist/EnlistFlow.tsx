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
  MIN_ACTIVE_USD_MICROS,
  SWAP_ROUTER,
  USDC_BASE,
  WAR_PRICE_POOLS,
  ZERO_ADDRESS,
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
import { type ReactNode, useEffect, useRef, useState } from "react";
import { waitForTransactionReceipt } from "viem/actions";
import { useAccount, useCapabilities, useChainId, useConfig, useReadContracts, useSendCalls, useSwitchChain, useWriteContract } from "wagmi";
import { getAccount, waitForCallsStatus } from "wagmi/actions";

import { ConnectButton } from "@/components/ConnectButton";
import { BUILDER_CODE_SUFFIX } from "@/lib/builder-code";
import { stockLogo } from "@/lib/stock-logos";
import { type EnlistArmy, armyUrl, isOpenRegistration } from "./army";
import { type EnlistProgress, hasUnconfirmedTransaction, parseProgress, progressKey, purchaseRecovery, remainingEnlistCalls, transactionStatus } from "./progress";

/** The company mark on a white tile, as on the site pages (lib/site/kit.ts stockMark). */
function Mark({ ticker, size }: { ticker: string; size: number }) {
  const l = stockLogo(ticker);
  return (
    <span
      aria-hidden="true"
      className="inline-grid flex-none place-items-center overflow-hidden bg-[#ffffff] shadow-[0_0_0_1px_rgba(10,11,13,0.08)]"
      style={{ width: size, height: size, borderRadius: size * 0.26 }}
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
/**
 * Buying (approve USDC, swap into the stock, enlist) exists only in a build with NEXT_PUBLIC_ENABLE_BUY=1, and only
 * for a visitor the page was told may buy (allowBuy: the account page turns it off for requests from the United
 * States, since these stocks are not offered to US persons). Everyone else gets the holder-only flow: enlist a
 * wallet that already holds the stock; no approval or swap is ever built.
 */
const BUY_ENABLED = process.env.NEXT_PUBLIC_ENABLE_BUY === "1";
/**
 * A custom buy amount, in dollars. The floor is above the $1 the registry needs because a $1 buy lands just under
 * it: the pool fee and the 1% slippage limit come off, and the enlistment would then be refused.
 */
const CUSTOM_MIN_USD = 2;
const CUSTOM_MAX_USD = 1000;
const customAmount = (text: string) => (/^\d{1,4}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN);
const STEP_LABEL: Record<EnlistStep, string> = { approve: "Approve USDC", swap: "Buy the stock", enlist: "Enlist" };
const STATUS_LABEL = { submitted: "Awaiting confirmation", confirmed: "Confirmed", reverted: "Did not complete" };
const explorer = (hash: Address) => `https://basescan.org/tx/${hash}`;

const fmtUsd = (micros: bigint) => `$${(Number(micros) / 1e6).toFixed(2)}`;
const fmtShares = (raw: bigint, multiplier: bigint) => ((Number(raw) / 1e8) * (Number(multiplier) / 1e18)).toFixed(6);

const walletRejected = (e: unknown) => /user rejected|user denied|rejected the request/i.test(e instanceof Error ? e.message : String(e));

function reason(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (walletRejected(e)) return "You cancelled this step in your wallet.";
  if (/HoldingTooSmall/.test(text)) return "The wallet holds less than $1 of this stock, so it cannot enlist yet.";
  if (/AlreadyInTribe/.test(text)) return "This wallet is already in this army.";
  if (/StalePrice|BadPrice/.test(text)) return "The price feed for this stock is not fresh right now. Try again later.";
  if (/Too little received|slippage|amountOutMinimum/i.test(text)) return "The swap could not meet your 1% slippage limit. Review the current quote before trying again.";
  return text.split("\n")[0]!.slice(0, 180);
}

export function EnlistFlow({ initial, armies, banner, back, allowBuy = false }: { initial: EnlistArmy; armies: EnlistArmy[]; banner?: ReactNode; back?: string; allowBuy?: boolean }) {
  const HOLDER_ONLY = !BUY_ENABLED || !allowBuy;
  const [{ ticker, id: tribeId }, setArmy] = useState(initial);
  const [usd, setUsd] = useState<number>(BUY_AMOUNTS_USD[0]);
  const [custom, setCustom] = useState("");
  const customValue = customAmount(custom);
  const customProblem = custom === "" ? null
    : Number.isNaN(customValue) ? "Enter dollars, for example 3 or 7.50."
    : customValue < CUSTOM_MIN_USD ? "The smallest buy is $" + CUSTOM_MIN_USD + ": after the pool fee, $1 would land under the $1 an army needs."
    : customValue > CUSTOM_MAX_USD ? "The largest buy here is $" + CUSTOM_MAX_USD + "."
    : null;
  const [confirmedFor, setConfirmedFor] = useState<Address>();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ scope: string; text: string } | null>(null);
  const [records, setRecords] = useState<Record<string, EnlistProgress | null>>({});
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const storageWritable = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const { address, connector, isConnected } = useAccount();
  const configuredChainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const config = useConfig();
  const { writeContractAsync } = useWriteContract();
  const { sendCallsAsync } = useSendCalls();
  const { data: capabilities } = useCapabilities({ query: { enabled: isConnected } });

  const token = tokenByTicker(ticker)!;
  const pool = WAR_PRICE_POOLS.find((p) => p.ticker === ticker)!;
  const account = address as Address | undefined;
  const scope = REGISTRY && account ? progressKey(BASE_CHAIN_ID, REGISTRY, account, ticker) : "";
  const progress = records[scope] ?? null;
  const progressReady = scope in records;
  const confirmed = !!account && confirmedFor === account;

  useEffect(() => {
    if (!scope) return;
    const load = () => {
      try {
        const saved = parseProgress(localStorage.getItem(scope));
        setRecords((current) => ({ ...current, [scope]: saved }));
      } catch {
        setRecords((current) => ({ ...current, [scope]: current[scope] ?? null }));
      }
    };
    load();
    const sync = (event: StorageEvent) => {
      if (event.key === scope || event.key === null) load();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [scope]);

  function save(next: EnlistProgress | null) {
    try {
      if (next) localStorage.setItem(scope, JSON.stringify(next));
      else localStorage.removeItem(scope);
      storageWritable.current = true;
    } catch {
      // Wallet progress still works for the current visit when storage is unavailable.
      storageWritable.current = false;
    }
    setRecords((current) => ({ ...current, [scope]: next }));
  }

  function resetProgress() {
    save(null);
    setNotice(null);
  }

  const { data, isFetching, refetch } = useReadContracts({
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
            { chainId: BASE_CHAIN_ID, abi: tribeRegistryAbi, address: REGISTRY, functionName: "minUsdMicros" },
            { chainId: BASE_CHAIN_ID, abi: erc20Abi, address: USDC_BASE as Address, functionName: "allowance", args: [account, SWAP_ROUTER] },
            { chainId: BASE_CHAIN_ID, abi: tribeRegistryAbi, address: REGISTRY, functionName: "tribe", args: [tribeId] },
          ] as const)
        : []),
    ] as never,
  }) as { data: { result?: unknown }[] | undefined; isFetching: boolean; refetch: () => Promise<{ data?: { result?: unknown }[]; isSuccess: boolean }> };

  const slot0 = data?.[0]?.result as readonly [bigint, ...unknown[]] | undefined;
  const fee = data?.[1]?.result as number | undefined;
  const tickSpacing = data?.[2]?.result as number | undefined;
  const multiplier = (data?.[3]?.result as bigint | undefined) ?? 10n ** 18n;
  const usdcBalance = data?.[4]?.result as bigint | undefined;
  const holding = data?.[5]?.result as readonly [bigint, bigint] | undefined;
  const member = data?.[6]?.result as { tribeId: number } | undefined;

  const minimum = (data?.[7]?.result as bigint | undefined) ?? MIN_ACTIVE_USD_MICROS;
  const registration = data?.[9]?.result;
  const registered = isOpenRegistration(registration, token);
  const walletReady = registered && holding !== undefined && member !== undefined && data?.[7]?.result !== undefined;
  const heldValue = holding?.[1] ?? 0n;
  const inThisArmy = member?.tribeId === tribeId;
  const inOtherArmy = !!member && member.tribeId !== 0 && !inThisArmy;
  const otherTicker = inOtherArmy ? armies.find((army) => army.id === member!.tribeId)?.ticker : undefined;
  const recovery = purchaseRecovery(progress, inThisArmy);
  const pending = hasUnconfirmedTransaction(progress);
  const awaitingWallet = progress?.awaitingWallet;
  const purchaseOnly = !!progress?.steps.includes("swap") && !progress.steps.includes("enlist");
  const needsBuy = !HOLDER_ONLY && walletReady && heldValue < minimum && recovery !== "finish";
  /** Holder-only: the holding was read and is under the registry minimum, so this wallet cannot enlist (or is inactive). */
  const belowMinimum = HOLDER_ONLY && walletReady && heldValue < minimum;
  const buyUsd = progress?.usdcIn ? Number(BigInt(progress.usdcIn)) / 1e6 : usd;
  const usdcIn = usdcUnits(buyUsd);
  const expected = slot0 && fee !== undefined ? quoteRawOut(usdcIn, slot0[0], fee, pool.stockIsToken1) : 0n;
  const minRawOut = withSlippage(expected);
  const shortUsdc = needsBuy && usdcBalance !== undefined && usdcBalance < usdcIn;
  const quoteReady = tickSpacing !== undefined && expected > 0n && minRawOut > 0n && usdcBalance !== undefined;
  const canBuy = needsBuy && quoteReady && !shortUsdc;
  const canEnlist = walletReady && !inThisArmy && heldValue >= minimum;
  const complete = recovery === "complete" && !pending && !awaitingWallet;
  const error = notice?.scope === scope ? notice.text : null;
  const connectCapabilities = (capabilities as Record<number, { atomic?: { status?: string }; atomicBatch?: { supported?: boolean } }> | undefined)?.[BASE_CHAIN_ID];
  const canBatch = connectCapabilities?.atomic?.status === "supported" || connectCapabilities?.atomic?.status === "ready" || connectCapabilities?.atomicBatch?.supported === true;

  function checkWallet(onBase: boolean) {
    if (!mounted.current) throw new Error("Return to the enlistment page to continue.");
    const current = getAccount(config);
    if (!account || current.address?.toLowerCase() !== account.toLowerCase() || !current.isConnected || current.connector?.uid !== connector?.uid) {
      throw new Error("Your wallet changed. Reconnect the original wallet to continue this enlistment.");
    }
    const chain = current.chainId ?? configuredChainId;
    if (onBase && chain !== BASE_CHAIN_ID) throw new Error("Switch your wallet to Base to continue.");
    return chain;
  }

  async function withWalletJob(job: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy("Checking wallet");
    setNotice(null);
    try {
      if (navigator.locks) {
        const walletScope = progressKey(BASE_CHAIN_ID, REGISTRY!, account!, "wallet");
        await navigator.locks.request(walletScope, { ifAvailable: true }, async (lock) => {
          if (!lock) throw new Error("An enlistment is already open for this wallet in another tab.");
          await job();
        });
      } else {
        await job();
      }
    } catch (e) {
      setNotice({ scope, text: reason(e) });
      void refetch();
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function recentProgress() {
    if (!storageWritable.current) return;
    try {
      const saved = parseProgress(localStorage.getItem(scope));
      if (JSON.stringify(saved) !== JSON.stringify(progress)) {
        setRecords((current) => ({ ...current, [scope]: saved }));
        throw new Error("Wallet progress changed in another tab. Review the updated steps before continuing.");
      }
    } catch (e) {
      if (!(e instanceof DOMException)) throw e;
    }
  }

  async function waitForStep(next: EnlistProgress, step: EnlistStep, timeout = 60_000) {
    const tx = next.transactions[step]!;
    let replaced = false;
    const receipt = await waitForTransactionReceipt(config.getClient({ chainId: BASE_CHAIN_ID }), {
      hash: tx.hash,
      timeout,
      onReplaced: ({ reason }) => { replaced = reason !== "repriced"; },
    });
    const status = receipt.status === "success" && !replaced ? "confirmed" : "reverted";
    const updated: EnlistProgress = { ...next, transactions: { ...next.transactions, [step]: { hash: receipt.transactionHash, status } } };
    save(updated);
    if (status !== "confirmed") throw new Error(`${STEP_LABEL[step]} did not complete on Base. Check the steps below.`);
    return updated;
  }

  async function waitForBatch(next: EnlistProgress, timeout = 60_000) {
    checkWallet(true);
    const result = await waitForCallsStatus(config, { id: next.batch!.id, connector, timeout });
    if (result.chainId !== BASE_CHAIN_ID || result.statusCode === 600) {
      throw new Error("The wallet could not verify a complete batch. Verify your wallet activity before starting another purchase.");
    }
    if (!result.status || result.status === "pending") throw new Error("The batch is still awaiting confirmation.");
    save({ ...next, batch: { ...next.batch!, status: result.status === "success" ? "confirmed" : "reverted", hashes: result.receipts?.map((receipt) => receipt.transactionHash) ?? [] } });
    if (result.status !== "success") throw new Error("The wallet batch failed on Base. Check the steps below.");
  }

  async function checkStatus() {
    if (!progress || !pending) return;
    await withWalletJob(async () => {
      setBusy("Checking confirmations");
      recentProgress();
      if (progress.batch?.status === "submitted") {
        if (checkWallet(false) !== BASE_CHAIN_ID) await switchChainAsync({ chainId: BASE_CHAIN_ID });
        await waitForBatch(progress, 8_000);
      }
      else {
        const step = progress.steps.find((step) => progress.transactions[step]?.status === "submitted");
        if (step) await waitForStep(progress, step, 8_000);
      }
      await refetch();
    });
  }

  async function run() {
    if (!REGISTRY || !account || !confirmed || !progressReady || (!canBuy && !canEnlist) || pending || awaitingWallet || complete) return;
    if (needsBuy && customProblem) return;
    const registry = REGISTRY;
    await withWalletJob(async () => {
      setBusy("Checking your holdings on Base");
      recentProgress();
      const refreshed = await refetch();
      const latest = refreshed.isSuccess ? refreshed.data : undefined;
      const currentHolding = (latest?.[5]?.result as readonly [bigint, bigint] | undefined)?.[1];
      const currentArmy = (latest?.[6]?.result as { tribeId: number } | undefined)?.tribeId;
      const currentMinimum = latest?.[7]?.result as bigint | undefined;
      if (!isOpenRegistration(latest?.[9]?.result, token)) throw new Error("Could not verify this army on Base. Refresh the page before continuing.");
      if (currentHolding === undefined || currentArmy === undefined || currentMinimum === undefined) throw new Error("Could not check your holding and membership. Try again.");
      if (currentArmy !== member?.tribeId || (currentHolding < currentMinimum) !== (heldValue < minimum)) {
        throw new Error("Your wallet holdings or membership changed. Review the updated action below.");
      }
      if (canBuy) {
        const latestUsdc = latest?.[4]?.result as bigint | undefined;
        if (latestUsdc === undefined) throw new Error("Could not check your USDC balance. Try again.");
        if (latestUsdc < usdcIn) throw new Error(`This wallet needs ${buyUsd} USDC on Base for this purchase.`);
        const latestSlot = latest?.[0]?.result as readonly [bigint, ...unknown[]] | undefined;
        const latestFee = latest?.[1]?.result as number | undefined;
        const latestTickSpacing = latest?.[2]?.result as number | undefined;
        if (!latestSlot || latestFee === undefined || latestTickSpacing === undefined) throw new Error("Could not check the buy quote on Base. Try again.");
        if (latestTickSpacing !== tickSpacing || quoteRawOut(usdcIn, latestSlot[0], latestFee, pool.stockIsToken1) < minRawOut) {
          throw new Error("The buy quote changed. Review the updated amount before continuing.");
        }
      }

      let referrer = progress?.referrer;
      if (!referrer) {
        let storedReferrer = ZERO_ADDRESS as Address;
        try { storedReferrer = referrerFrom(localStorage.getItem("tickertribes:ref"), account); }
        catch { /* A direct recruit link also works without local storage. */ }
        referrer = storedReferrer === ZERO_ADDRESS
          ? referrerFrom(new URLSearchParams(window.location.search).get("ref"), account)
          : storedReferrer;
      }
      const remaining = remainingEnlistCalls({
        registry,
        account,
        tribeId,
        referrer,
        buy: !HOLDER_ONLY && canBuy && tickSpacing !== undefined ? { token: token.address as Address, tickSpacing, usdcIn, minRawOut, deadline: BigInt(Math.floor(Date.now() / 1000) + 600) } : undefined,
        enlist: currentArmy !== tribeId,
      }, progress, latest?.[8]?.result as bigint | undefined);
      if (!remaining.length) return;
      // Holder-only: nothing but the enlistment may ever be sent, whatever progress an earlier build saved.
      if (HOLDER_ONLY && remaining.some((call) => call.step !== "enlist")) throw new Error("Buying is not available here. This page only enlists a wallet that already holds the stock.");
      const steps = remaining.map((call) => call.step);
      let next: EnlistProgress = progress ?? { steps, referrer, transactions: {} };
      next = { ...next, steps: [...new Set([...next.steps, ...steps])], usdcIn: canBuy ? usdcIn.toString() : next.usdcIn, batch: undefined };

      if (checkWallet(false) !== BASE_CHAIN_ID) {
        setBusy("Switching to Base");
        await switchChainAsync({ chainId: BASE_CHAIN_ID });
      }
      checkWallet(true);

      try {
        if (canBatch && remaining.length > 1) {
          const transactions = { ...next.transactions };
          for (const { step } of remaining) delete transactions[step];
          next = { ...next, transactions, awaitingWallet: "batch" };
          save(next);
          setBusy("Confirm the batch in your wallet");
          const { id } = await sendCallsAsync({
            account,
            connector,
            chainId: BASE_CHAIN_ID,
            forceAtomic: true,
            calls: remaining.map(({ step: _step, address: to, ...call }) => ({ to, ...call })) as never,
            capabilities: { dataSuffix: { value: BUILDER_CODE_SUFFIX, optional: true } } as never,
          });
          next = { ...next, awaitingWallet: undefined, batch: { id, status: "submitted", hashes: [] } };
          save(next);
          setBusy("Waiting for Base");
          await waitForBatch(next);
        } else {
          for (const [i, { step, ...call }] of remaining.entries()) {
            checkWallet(true);
            next = { ...next, awaitingWallet: step };
            save(next);
            setBusy(`${STEP_LABEL[step]} (${i + 1} of ${remaining.length}): confirm in your wallet`);
            const hash = await writeContractAsync({ account, connector, chainId: BASE_CHAIN_ID, ...call, dataSuffix: BUILDER_CODE_SUFFIX } as never);
            next = { ...next, awaitingWallet: undefined, transactions: { ...next.transactions, [step]: { hash, status: "submitted" } } };
            save(next);
            setBusy(`${STEP_LABEL[step]} (${i + 1} of ${remaining.length}): waiting for Base`);
            next = await waitForStep(next, step);
          }
        }
        await refetch();
      } catch (e) {
        if (next.awaitingWallet && walletRejected(e)) save({ ...next, awaitingWallet: undefined });
        throw e;
      }
    });
  }

  const action = recovery === "finish"
    ? "Finish enlistment"
    : needsBuy
      ? inThisArmy ? `Buy $${buyUsd} of ${token.symbol}` : `Buy $${buyUsd} and ${inOtherArmy ? "defect" : "enlist"}`
      : canEnlist ? `${inOtherArmy ? "Defect to" : "Enlist in"} ${ticker} Army` : null;

  async function clearUnverifiedPrompt() {
    if (!progress || !awaitingWallet || pending) return;
    await withWalletJob(async () => {
      recentProgress();
      checkWallet(false);
      await refetch();
      save({ ...progress, awaitingWallet: undefined });
    });
  }

  const panel = "min-w-0 rounded-3xl bg-base-gray p-5 sm:p-8";
  const soft = "rounded-2xl bg-base-card";
  const ghostBtn = "inline-flex min-h-11 items-center rounded-full bg-base-card px-5 py-2 text-center font-semibold transition-colors hover:bg-gray-700 active:scale-[0.97]";
  const steps = recovery === "finish"
    ? [
        ["Purchased", `${token.symbol} is in your wallet`],
        ["Enlist", `finish joining the ${ticker} Army`],
        ["Snapshot", "the next daily snapshot counts qualifying holdings"],
      ]
    : needsBuy
    ? [
        ["Approve", `USDC for exactly $${buyUsd}`],
        ["Buy", `${token.symbol} through its Aerodrome pool, into your own wallet`],
        ...(inThisArmy ? [] : [["Enlist", `in the ${ticker} Army onchain; your streak starts at 00:00 UTC`]]),
      ]
    : [
        ["Hold", `$1 or more of ${token.symbol} in this wallet`],
        ["Enlist", `in the ${ticker} Army onchain`],
        ["Snapshot", "every day at 00:00 UTC adds a day to your streak"],
      ];

  return (
    <>
      <section className="wallet-wrap acct-hero">
        <div className="pb-7 pt-6 sm:pb-10 sm:pt-10">
          {banner}
          <p className="font-mono text-[13px] text-gray-400">
            <a className="inline-flex min-h-11 items-center hover:text-white hover:underline" href="/#armies">
              Armies
            </a>{" "}
            / Join
          </p>
          <div className="mt-4 flex items-center gap-5">
            <span className="hidden sm:inline-grid">
              <Mark ticker={ticker} size={84} />
            </span>
            <h1>Join the {ticker} Army</h1>
          </div>
          <p className="wallet-lead mt-4 max-w-[56ch]">
            Hold $1 or more of {token.symbol} in your own wallet and you are a soldier. Ticker Tribes never holds your stock.
          </p>
          <div role="group" aria-label="Army" className="mt-6 grid grid-cols-5 gap-1.5 sm:mt-8 sm:gap-2 xl:grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] xl:gap-1.5">
            {armies.filter((army) => army.open).map((t) => (
              <button
                key={t.ticker}
                type="button"
                aria-pressed={t.ticker === ticker}
                onClick={() => {
                  window.history.replaceState(null, "", armyUrl(window.location.href, t.ticker));
                  setArmy(t);
                }}
                disabled={!!busy}
                className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-1 rounded-xl px-1 font-mono text-[11px] font-medium transition-colors duration-200 active:scale-95 sm:min-h-12 sm:flex-row sm:gap-2 sm:rounded-2xl sm:text-sm ${
                  t.ticker === ticker
                    ? "bg-base-blue text-on-accent"
                    : "bg-base-gray text-white hover:bg-gray-700"
                }`}
              >
                <Mark ticker={t.ticker} size={30} />
                <span>{t.ticker}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="wallet-wrap enlist-grid grid grid-cols-1 gap-5 pb-16 sm:gap-6 lg:grid-cols-12 lg:pb-24">
        <div className={`${panel} space-y-6 self-start lg:col-span-7`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-2xl font-bold tracking-[-0.03em]">{recovery === "finish" ? "Finish enlistment" : needsBuy ? inThisArmy ? "Buy stock" : "Buy and enlist" : !isConnected && !HOLDER_ONLY ? "Buy or enlist" : "Enlist"}</h2>
            <span className="font-mono text-sm text-gray-400">{token.symbol}</span>
          </div>

          {!REGISTRY ? (
            <p className={`${soft} p-5 text-gray-200`}>
              Enlisting has not opened yet. The army registry is not deployed on Base. You can already hold the stock; your
              wallet enlists here once it opens.
            </p>
          ) : !isConnected ? (
            <div className="space-y-4">
              <p className="text-gray-300">{HOLDER_ONLY ? "Connect the wallet that holds the stock." : `Connect your wallet to buy ${token.symbol} with USDC, or to enlist with the ${token.symbol} it already holds.`}</p>
              <ConnectButton />
            </div>
          ) : complete ? (
            <div className="space-y-4 rounded-xl border border-base-blue/40 bg-base-blue/15 p-5" role="status">
              <p className="text-xl font-medium">{purchaseOnly ? `Your ${token.symbol} purchase confirmed.` : `Enlistment in the ${ticker} Army confirmed.`}</p>
              <p className="text-gray-200">{purchaseOnly ? "The stock is in your wallet." : "The Weekend War score updates at the next hourly scoring. Your hold streak starts at the next daily snapshot, just after 00:00 UTC."}</p>
              {progress?.transactions.enlist?.hash && (
                <p><a className="underline underline-offset-2" href={explorer(progress.transactions.enlist.hash)} target="_blank" rel="noreferrer">View the enlistment on Basescan</a></p>
              )}
              <div className="flex flex-wrap gap-3 pt-1">
                {back && (
                  <a className="inline-flex h-11 items-center rounded-full bg-base-blue px-5 font-semibold text-on-accent transition-transform hover:translate-x-0.5 active:scale-[0.97]" href={back}>
                    Back to the matchup
                  </a>
                )}
                <a className={back ? ghostBtn : "inline-flex h-11 items-center rounded-full bg-base-blue px-5 font-semibold text-on-accent transition-transform hover:translate-x-0.5 active:scale-[0.97]"} href={`/army/${ticker}`}>
                  See the {ticker} Army
                </a>
                <a className={ghostBtn} href={`/soldier/${account?.toLowerCase()}`}>
                  Get your Shareholder Card
                </a>
                <button type="button" className={ghostBtn} onClick={() => navigator.clipboard?.writeText(`${location.origin}/army/${ticker}?ref=${account}`)}>
                  Copy your recruit link
                </button>
                <button type="button" className={ghostBtn} disabled={!!busy} onClick={resetProgress}>Back to wallet</button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <dl className="grid gap-3 min-[420px]:grid-cols-2">
                <div className={`${soft} p-5`}>
                  <dt className="text-sm text-gray-400">Your {token.symbol}</dt>
                  <dd className="mt-1 text-3xl font-medium tabular-nums tracking-[-0.03em]">{holding ? fmtUsd(heldValue) : "—"}</dd>
                </div>
                {HOLDER_ONLY ? (
                  <div className={`${soft} p-5`}>
                    <dt className="text-sm text-gray-400">Needed to enlist</dt>
                    <dd className="mt-1 text-3xl font-medium tabular-nums tracking-[-0.03em]">{fmtUsd(minimum)}</dd>
                  </div>
                ) : (
                  <div className={`${soft} p-5`}>
                    <dt className="text-sm text-gray-400">Your USDC</dt>
                    <dd className="mt-1 text-3xl font-medium tabular-nums tracking-[-0.03em]">{usdcBalance !== undefined ? fmtUsd(usdcBalance) : "—"}</dd>
                  </div>
                )}
              </dl>

              {inOtherArmy && (
                <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-amber-100">
                  This wallet is in {otherTicker ? `the ${otherTicker} Army` : "another army"}. Joining {ticker} is a public defection and your hold streak starts again.
                </p>
              )}
              {belowMinimum && recovery !== "finish" && (
                <div className={`${soft} space-y-3 p-5`} role="status">
                  <p className="text-lg font-semibold">This wallet holds less than {fmtUsd(minimum)} of {token.symbol}.</p>
                  <p className="text-gray-400">
                    {inThisArmy
                      ? `It is in the ${ticker} Army but counts as inactive until it holds ${fmtUsd(minimum)} or more at a snapshot.`
                      : BUY_ENABLED
                        ? `The wallet can enlist once it holds ${fmtUsd(minimum)} or more of ${token.symbol}. Buying here is not offered in your region.`
                        : `An army is for holders: the wallet can enlist once it holds ${fmtUsd(minimum)} or more of ${token.symbol}. Ticker Tribes does not sell stock.`}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <a className={ghostBtn} href={back ?? "/war"}>{back ? "Back to the matchup" : "Watch the Weekend War"}</a>
                    <button type="button" className={ghostBtn} onClick={() => void refetch()}>Check again</button>
                  </div>
                </div>
              )}
              {walletReady && inThisArmy && !needsBuy && !belowMinimum && (
                <div className={`${soft} space-y-3 p-5`}>
                  <p className="text-lg font-semibold">This wallet is an active soldier of the {ticker} Army.</p>
                  <p className="text-gray-400">Your streak, rank, recruit link and the countdown to the next snapshot are on your page.</p>
                  <a className="inline-flex h-11 items-center rounded-full bg-base-blue px-5 font-semibold text-on-accent transition-transform active:scale-[0.97]" href={`/soldier/${account?.toLowerCase()}`}>
                    Open My army
                  </a>
                </div>
              )}

              {(!walletReady || (needsBuy && !quoteReady)) && (
                <div className={`${soft} space-y-3 p-4`} role="status">
                  <p>{isFetching ? "Checking your wallet and price on Base…" : registration && !registered ? "This army’s registration changed. Refresh the page to see which armies are open." : !walletReady ? "Your holdings or membership could not be checked." : "The buy quote is unavailable."}</p>
                  {!isFetching && <button type="button" className={ghostBtn} onClick={() => void refetch()}>Try again</button>}
                </div>
              )}

              {recovery === "finish" && (
                <div className={`${soft} space-y-3 p-4 text-gray-200`} role="status">
                  <p>{walletReady && !canEnlist
                    ? `Your purchase confirmed. This wallet must hold at least ${fmtUsd(minimum)} of ${token.symbol} to finish enlisting.`
                    : "Your purchase confirmed. Finish enlisting with the stock in your wallet."}</p>
                  {walletReady && !canEnlist && !pending && !awaitingWallet && <button type="button" className={ghostBtn} disabled={!!busy} onClick={resetProgress}>{HOLDER_ONLY ? "Clear these saved steps" : "Start a new purchase"}</button>}
                </div>
              )}

              {needsBuy && (
                <div className="space-y-3">
                  <p className="text-sm text-gray-400">Buy with USDC</p>
                  <div role="group" aria-label="Purchase amount" className="grid grid-cols-3 gap-2">
                    {BUY_AMOUNTS_USD.map((a) => (
                      <button
                        key={a}
                        type="button"
                        aria-pressed={a === buyUsd}
                        onClick={() => { setUsd(a); setCustom(""); }}
                        disabled={!!busy || !!progress?.usdcIn}
                        className={`h-12 rounded-full text-base font-semibold transition-all duration-200 active:scale-95 ${
                          a === buyUsd && custom === "" ? "bg-white text-black" : "bg-base-card text-gray-200 hover:bg-gray-700"
                        }`}
                      >
                        ${a}
                      </button>
                    ))}
                  </div>
                  <label className="block">
                    <span className="text-sm text-gray-400">Or another amount, {"$" + CUSTOM_MIN_USD} to {"$" + CUSTOM_MAX_USD}</span>
                    <span className={`${soft} mt-2 flex h-12 items-center gap-2 px-4 focus-within:ring-2 focus-within:ring-base-blue ${custom !== "" && !customProblem ? "ring-2 ring-base-blue" : ""}`}>
                      <span className="text-gray-400">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="Amount"
                        aria-label="Custom purchase amount in dollars"
                        aria-invalid={!!customProblem}
                        value={custom}
                        disabled={!!busy || !!progress?.usdcIn}
                        onChange={(e) => {
                          const text = e.target.value.trim().replace(/^\$/, "");
                          setCustom(text);
                          const value = customAmount(text);
                          // an empty box goes back to the first preset (shown selected), never the last amount typed
                          if (text === "") setUsd(BUY_AMOUNTS_USD[0]);
                          else if (value >= CUSTOM_MIN_USD && value <= CUSTOM_MAX_USD) setUsd(value);
                        }}
                        className="h-full min-w-0 flex-1 bg-transparent text-base font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-gray-400"
                      />
                      <span className="text-sm text-gray-400">USDC</span>
                    </span>
                  </label>
                  {customProblem && <p className="text-sm text-amber-200" role="alert">{customProblem}</p>}
                  <dl className={`${soft} divide-y divide-white/10 px-4 text-sm`}>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">You get about</dt>
                      <dd className="font-mono tabular-nums">{expected > 0n ? `${fmtShares(expected, multiplier)} ${token.symbol}` : "—"}</dd>
                    </div>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">At least ({DEFAULT_SLIPPAGE_BPS / 100}% slippage limit)</dt>
                      <dd className="font-mono tabular-nums">{expected > 0n ? `${fmtShares(minRawOut, multiplier)} ${token.symbol}` : "—"}</dd>
                    </div>
                    <div className="flex justify-between py-3">
                      <dt className="text-gray-400">Pool fee</dt>
                      <dd className="font-mono tabular-nums">{fee !== undefined ? `${(fee / 10_000).toFixed(2)}%` : "—"}</dd>
                    </div>
                  </dl>
                  {shortUsdc && <p className="text-amber-200">This wallet has less than ${buyUsd} of USDC on Base.</p>}
                  {progress?.usdcIn && !pending && !awaitingWallet && (
                    <button type="button" className={ghostBtn} disabled={!!busy} onClick={resetProgress}>Change purchase amount</button>
                  )}
                </div>
              )}

              {action && !pending && !awaitingWallet && <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-200">
                <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-base-blue" checked={confirmed} onChange={(e) => setConfirmedFor(e.target.checked ? account : undefined)} />
                <span>I am not a US person, and tokenized stocks are allowed where I live. This is not investment advice.</span>
              </label>}

              {(busy || (action && !pending && !awaitingWallet)) && (
                <button
                  type="button"
                  onClick={run}
                  disabled={!progressReady || !confirmed || !!busy || (!canBuy && !canEnlist) || (needsBuy && !!customProblem)}
                  className="group min-h-14 w-full rounded-full bg-base-blue px-4 py-3 font-semibold text-on-accent transition-all duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                >
                  {busy ?? action}
                  {!busy && <span className="ml-2 inline-block transition-transform duration-200 group-hover:translate-x-1">→</span>}
                </button>
              )}
              {needsBuy && !busy && !pending && !awaitingWallet && (
                <p className="text-xs text-gray-400">
                  {canBatch ? "Your wallet can confirm these steps together." : "Confirm each step in your wallet."} The USDC approval is for exactly ${buyUsd}.
                </p>
              )}
            </div>
          )}
          {isConnected && progress && (
            <div className={`${soft} space-y-3 p-4`} aria-live="polite">
              <h3 className="font-medium">Transaction progress</h3>
              <ol className="space-y-2 text-sm">
                {progress.steps.map((step) => {
                  const status = transactionStatus(progress, step);
                  const hash = progress.transactions[step]?.hash;
                  const signing = awaitingWallet === step || awaitingWallet === "batch";
                  return <li key={step} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span>{STEP_LABEL[step]}</span>
                    <span className="text-gray-300">{signing ? "Awaiting wallet" : status ? STATUS_LABEL[status] : "Not sent"}{hash && <> · <a className="underline underline-offset-2" href={explorer(hash)} target="_blank" rel="noreferrer">View receipt</a></>}</span>
                  </li>;
                })}
              </ol>
              {progress.batch?.hashes.map((hash) => <a key={hash} className="block text-sm underline underline-offset-2" href={explorer(hash)} target="_blank" rel="noreferrer">View batch receipt</a>)}
              {pending && !busy && <button type="button" className={ghostBtn} onClick={checkStatus}>Check transaction status</button>}
              {awaitingWallet && !busy && <div className="space-y-2 text-sm text-gray-300">
                <p>The wallet did not return a transaction ID. Check your wallet activity before continuing.</p>
                <button type="button" className={ghostBtn} onClick={clearUnverifiedPrompt}>Nothing was submitted</button>
              </div>}
            </div>
          )}
          {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-100" role="alert">{error}</p>}
        </div>

        <aside className="min-w-0 px-1 py-3 sm:px-6 lg:col-span-5 lg:py-7">
          <h2 className="text-2xl font-bold tracking-[-0.03em]">What happens</h2>
          <ol className="mt-5 space-y-3">
            {steps.map(([head, text], i) => (
              <li key={head} className="flex items-start gap-4 py-1">
                <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-white font-mono text-sm font-medium text-black">{i + 1}</span>
                <span>
                  <b className="block font-medium">{head}</b>
                  <span className="text-sm text-gray-400">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </aside>
        <section className={`${panel} space-y-3 lg:col-span-7`}>
          <h2 className="text-2xl font-bold tracking-[-0.03em]">What you need</h2>
          <ul className="space-y-2 text-gray-400">
            <li className={`${soft} p-4`}><b className="block font-semibold text-white">A wallet on Base</b>Coinbase Wallet, Rabby, MetaMask, or Farcaster's own inside the mini app.</li>
            {HOLDER_ONLY ? (
              <li className={`${soft} p-4`}><b className="block font-semibold text-white">$1 or more of the stock</b>Already in that wallet, as the Coinbase tokenized stock on Base. {BUY_ENABLED ? "Buying here is not offered in your region." : "This page does not sell it."}</li>
            ) : (
              <li className={`${soft} p-4`}><b className="block font-semibold text-white">USDC on Base</b>$5, $10, $25 or your own amount from $2, for the buy. Skip it if the wallet already holds $1 or more of the stock.</li>
            )}
            <li className={`${soft} p-4`}><b className="block font-semibold text-white">A little ETH on Base</b>For the network fee of the enlistment, usually a few cents.</li>
          </ul>
        </section>
        <section className={`${panel} space-y-3 lg:col-span-5`}>
          <h2 className="text-2xl font-bold tracking-[-0.03em]">Before you join</h2>
          <a className="flex items-center justify-between rounded-2xl bg-base-card p-4 transition-colors hover:bg-gray-700" href={`/army/${ticker}`}>
            <span>See who is in the {ticker} Army</span>
            <span aria-hidden="true">→</span>
          </a>
          <a className="flex items-center justify-between rounded-2xl bg-base-card p-4 transition-colors hover:bg-gray-700" href="/war">
            <span>Check the Weekend War standings</span>
            <span aria-hidden="true">→</span>
          </a>
          <a className="flex items-center justify-between rounded-2xl bg-base-card p-4 transition-colors hover:bg-gray-700" href="/ranks">
            <span>How ranks are earned</span>
            <span aria-hidden="true">→</span>
          </a>
          <p className="pt-2 text-sm text-gray-400">Coinbase tokenized stocks are not available to US persons. Not investment advice.</p>
        </section>
      </div>
    </>
  );
}
