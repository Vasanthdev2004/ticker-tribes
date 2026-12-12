"use client";

import { useEffect, useState } from "react";
import { isAddressEqual, type Address, type Hash } from "viem";
import { base } from "viem/chains";
import { useAccount, useConfig, useSwitchChain } from "wagmi";
import { getAccount, getWalletClient } from "wagmi/actions";

import { ConnectButton } from "@/components/ConnectButton";
import { client, readRegistrations, registrationCall, registry, type RegistrySnapshot } from "./registration";

const button = "inline-flex min-h-12 items-center justify-center rounded-full bg-base-blue px-6 font-semibold text-on-accent disabled:opacity-50";

function AddressLink({ label, value }: { label: string; value: Address }) {
  return <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
    <dt className="w-16 shrink-0 text-gray-400">{label}</dt>
    <dd className="break-all font-mono text-xs">
      <a className="underline underline-offset-4" href={`https://basescan.org/address/${value}`} target="_blank" rel="noreferrer">{value}</a>
    </dd>
  </div>;
}

function message(error: unknown) {
  if (!(error instanceof Error)) return "Could not verify the registry. Check Base and try again.";
  if (/user rejected|user denied|reject.*request/i.test(error.message)) return "The wallet cancelled this request.";
  return (error as { shortMessage?: string }).shortMessage ?? error.message.split("\n")[0];
}

export function AddArmies() {
  const { address, chainId } = useAccount();
  const config = useConfig();
  const { switchChainAsync } = useSwitchChain();
  const [snapshot, setSnapshot] = useState<RegistrySnapshot>();
  const [busy, setBusy] = useState("Reading the registry…");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<Hash>();

  async function refresh() {
    setBusy("Reading the registry…");
    setError("");
    try {
      setSnapshot(await readRegistrations());
    } catch (e) {
      setSnapshot(undefined);
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  useEffect(() => { void refresh(); }, []);

  const isOwner = !!address && !!snapshot && isAddressEqual(snapshot.owner, address);
  async function add(ticker: string) {
    if (busy || !address || !isOwner || chainId !== base.id) return;
    setBusy(`Checking ${ticker} on Base…`);
    setError("");
    setHash(undefined);
    try {
      const current = await readRegistrations();
      setSnapshot(current);
      const call = registrationCall(current, address, ticker);
      await client.simulateContract(call);

      const wallet = await getWalletClient(config, { account: address, chainId: base.id });
      const connected = getAccount(config);
      if (!connected.address || !isAddressEqual(connected.address, address) || connected.chainId !== base.id)
        throw new Error("The wallet or network changed. Check the connection and try again.");
      setBusy(`Confirm the ${ticker} registration in your wallet.`);
      const tx = await wallet.writeContract({ ...call, chain: base });
      setHash(tx);
      setBusy(`Waiting for two confirmations for ${ticker}…`);
      const receipt = await client.waitForTransactionReceipt({ hash: tx, confirmations: 2 });
      setHash(receipt.transactionHash);
      if (receipt.status !== "success") throw new Error("The transaction reverted. Check the receipt.");
      const fresh = await readRegistrations();
      setSnapshot(fresh);
      if (fresh.rows.find(row => row.stock.ticker === ticker)?.status.state !== "registered")
        throw new Error("The registry has not confirmed this army yet. Check the receipt and refresh.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  return <>
    <section className="acct-hero pb-8 pt-14 lg:pt-20">
      <p className="font-mono text-sm text-gray-400">Base mainnet · Registry owner</p>
      <h1 className="mt-4">Register armies</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-gray-300">
        Each signature adds one stock to the existing registry. Check the token and price feed before confirming.
        The wallet pays network fees only.
      </p>
    </section>
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="space-y-5 self-start rounded-3xl bg-base-gray p-6">
        <h2 className="text-2xl font-semibold tracking-tight">Current registry</h2>
        <dl className="space-y-3">
          <AddressLink label="Registry" value={registry} />
          {snapshot && <AddressLink label="Owner" value={snapshot.owner} />}
        </dl>
        {snapshot && <p className="text-sm text-gray-300">
          {snapshot.count} registered · Block {snapshot.blockNumber.toString()}
        </p>}
        <div className="flex flex-wrap gap-3">
          {!address && <ConnectButton />}
          {isOwner && chainId !== base.id && (
            <button type="button" className={button} disabled={!!busy} onClick={() => {
              void switchChainAsync({ chainId: base.id }).catch(e => setError(message(e)));
            }}>Switch to Base</button>
          )}
          <button type="button" className="rounded-full bg-base-card px-5 font-semibold" disabled={!!busy} onClick={refresh}>Check again</button>
        </div>
        {address && snapshot && !isOwner && <p role="status">Only the registry owner can register an army. Switch wallets to continue.</p>}
        <div aria-live="polite" className="space-y-2">
          {busy && <p>{busy}</p>}
          {error && <p className="text-red-400" role="alert">{error}</p>}
          {hash && <a className="underline underline-offset-4" href={`https://basescan.org/tx/${hash}`} target="_blank" rel="noreferrer">View transaction on BaseScan</a>}
        </div>
      </section>
      <ul className="divide-y divide-white/10" aria-label="Expansion stocks">
        {snapshot?.rows.map(({ stock, status }) => (
          <li key={stock.address} className="space-y-4 py-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-3xl font-semibold tracking-tight">{stock.symbol}</h2>
              {status.state === "ready" && isOwner && chainId === base.id && (
                <button type="button" className={button} disabled={!!busy || !!error} onClick={() => add(stock.ticker)}>Register {stock.ticker}</button>
              )}
              {status.state === "registered" && <span className="font-mono text-sm">Army #{status.id} · {status.open ? "Open" : "Closed"}</span>}
              {status.state === "ready" && (!isOwner || chainId !== base.id) && <span className="text-gray-300">Awaiting owner</span>}
            </div>
            <dl className="space-y-2">
              <AddressLink label="Token" value={stock.address} />
              <AddressLink label="Feed" value={stock.chainlinkFeed} />
            </dl>
            {status.state === "blocked" && <p className="text-red-400">{status.reason}</p>}
          </li>
        ))}
      </ul>
    </div>
  </>;
}
