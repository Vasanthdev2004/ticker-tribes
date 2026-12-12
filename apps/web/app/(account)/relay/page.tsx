"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useAccount, useSignMessage, useSwitchChain } from "wagmi";
import { BASE_CHAIN_ID } from "@ticker-tribes/shared";
import { ConnectButton } from "@/components/ConnectButton";
import { PASS, road, simulate, VERSION } from "../../../public/race/relay-core.js";

const key = "tickertribes:relay:" + VERSION;
async function send(data: object) {
  const r = await fetch("/api/race/relay", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error);
  return body;
}

export default function Captain() {
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const [drive, setDrive] = useState<{ inputs: string; ms: number; speed: number } | null>(null);
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const inputs = sessionStorage.getItem(key);
      const leg = inputs && simulate(inputs);
      if (inputs && leg) setDrive({ inputs, ms: leg.ms, speed: Math.round(leg.car.speed * 3.6) });
    } catch { setError("Allow tab storage before starting your opening leg."); }
  }, []);
  useEffect(() => setConsent(false), [address]);

  async function publish() {
    if (!drive || !address || pending || !consent) return;
    setPending("Checking your NVDAc balance at a finalized Base block…");
    setError("");
    try {
      if (chainId !== BASE_CHAIN_ID) await switchChainAsync({ chainId: BASE_CHAIN_ID });
      const { nonce, message } = await send({ action: "prepare", name, wallet: address, inputs: drive.inputs });
      setPending("Confirm the drive and public name in your wallet.");
      const signature = await signMessageAsync({ message, account: address });
      setPending("Verifying the signature and your opening split…");
      const { id } = await send({ action: "publish", nonce, signature, inputs: drive.inputs });
      sessionStorage.removeItem(key);
      location.replace("/race?relay=" + id + "&invite=1");
    } catch (e) {
      setError(e instanceof Error && e.message.length < 220 ? e.message : "Verification pending. Keep this tab open and retry.");
      setPending("");
    }
  }

  return <section className="wallet-wrap captain-page">
    <div>
      <p className="font-mono text-[13px] text-gray-400">NVDAc / Captain relay</p>
      <h1 className="mt-4">Pass the Wheel</h1>
      <p className="wallet-lead py-5">Drive the opening leg on Palm Coast. Your friend takes the wheel with your speed, boost and candles.</p>
      {drive ? <div className="space-y-5 rounded-3xl bg-base-gray p-5 sm:p-7">
        <h2 className="text-2xl font-semibold tracking-tight">Your handoff is ready</h2>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-base-card p-3 sm:p-4"><dt className="text-sm text-gray-400">First leg</dt><dd className="mt-1 font-mono font-medium sm:text-xl">{(drive.ms / 1000).toFixed(3)} s</dd></div>
          <div className="rounded-2xl bg-base-card p-3 sm:p-4"><dt className="text-sm text-gray-400">Exit speed</dt><dd className="mt-1 font-mono font-medium sm:text-xl">{drive.speed} km/h</dd></div>
        </dl>
        <p>Publish with a message signature from a wallet holding at least $1 of NVDAc at the finalized snapshot. No transaction or fee.</p>
        <label className="block">Public captain name
          <input className="mt-2 block w-full rounded-xl border border-white/10 bg-base-card px-4 py-3" autoComplete="off" minLength={2} maxLength={14} placeholder="Captain name" aria-describedby="name-format" value={name} disabled={!!pending} onChange={(e) => setName(e.target.value)} />
        </label>
        <p id="name-format" className="text-sm text-gray-400">Use 2–14 letters, numbers, hyphens or underscores. Start with a letter or number.</p>
        <label className="flex cursor-pointer items-start gap-3 text-sm"><input className="mt-0.5 size-[18px] shrink-0 accent-base-blue" type="checkbox" checked={consent} disabled={!!pending} onChange={(e) => setConsent(e.target.checked)} />
          I agree to publish my display name, wallet address, snapshot balance, signature and replay. Anyone with the link can drive the second leg.</label>
        {!address ? <ConnectButton /> : <button type="button" className="w-full rounded-full bg-base-blue px-5 py-3 font-semibold text-on-accent transition-colors hover:bg-[#0000d1] disabled:opacity-50" disabled={!consent || !!pending || !/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(name)} onClick={publish}>
          {pending || "Verify NVDAc and publish"}
        </button>}
      </div> : <p>Your captain drive stays in this tab until you verify $1 of NVDAc and sign to publish it. Guests need no wallet.</p>}
      <p role="status" className="mt-4 text-red-400 empty:hidden">{error}</p>
      <a href="/race?relay=start" className={`mt-5 inline-flex min-h-12 items-center gap-3 rounded-full px-6 py-3 font-semibold transition-colors ${drive ? "bg-base-gray hover:bg-gray-700" : "bg-base-blue text-on-accent hover:bg-[#0000d1]"}`}>{drive ? "Drive again" : "Start opening leg"} <span aria-hidden="true">→</span></a>
      <p className="mt-6 text-sm text-gray-400">The fastest pair appears on the NVDA Army page until Friday at 21:00 UTC. No prizes, referral credit or Weekend War points.</p>
    </div>
    <aside className="captain-track" aria-label="Relay distances">
      <h2 className="text-3xl font-semibold tracking-tight">Palm Coast</h2>
      <div className="captain-split" aria-hidden="true" style={{ "--pass": `${PASS / road.roadEnd * 100}%` } as CSSProperties} />
      <dl className="flex justify-between gap-3 text-sm">
        <div><dt>Captain</dt><dd className="font-mono">{PASS.toLocaleString("en-US")} m</dd></div>
        <div className="text-right"><dt>Guest</dt><dd className="font-mono">{(road.roadEnd - PASS).toLocaleString("en-US")} m</dd></div>
      </dl>
    </aside>
  </section>;
}
