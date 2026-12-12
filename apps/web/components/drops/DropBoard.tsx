"use client";

import { useEffect, useState } from "react";
import { useAccount, useSignMessage, useSwitchChain } from "wagmi";
import { ConnectButton } from "../ConnectButton";
import {
  DROP_EXPLORER, DROP_LANES, dropCheckInMessage, dropHosts, dropPath,
  type DropLaneKey, type DropRules, type DropState,
} from "@/lib/drops/rules";
import type { DropVerdict } from "@/lib/drops/verify";

const format = (n: number) => n.toLocaleString("en-US");
const short = (a: string) => a.slice(0, 8) + "…" + a.slice(-6);
const receiptKey = (id: string, wallet: string) => "tickertribes:drop:" + id + ":" + wallet.toLowerCase();

function span(seconds: number) {
  const m = Math.max(1, Math.round(Math.abs(seconds) / 60));
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  if (h < 48) return h + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
  return Math.floor(h / 24) + " d" + (h % 24 ? " " + (h % 24) + " h" : "");
}

function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  return (
    <div className="cup-copy">
      <button className="cup-quiet" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); }
        catch { setManual(true); }
      }}>{copied ? "Link copied" : label}</button>
      {manual && <input aria-label={label} readOnly value={url} onFocus={(event) => event.target.select()} />}
    </div>
  );
}

export function DropBoard({ rules, invited }: { rules: DropRules; invited?: DropLaneKey }) {
  const [state, setState] = useState<DropState | null>(null);
  const [unavailable, setUnavailable] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [lane, setLane] = useState<DropLaneKey | undefined>(invited);
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<{ wallet: string; lane: DropLaneKey } | null>(null);
  const [replay, setReplay] = useState<"idle" | "loading" | "error" | DropVerdict>("idle");
  /** What the host's own page says after its own check: serving the release, still locked, or not reachable. */
  const [hostSays, setHostSays] = useState<Record<string, "serving" | "failing" | "locked" | "unreachable">>({});
  const hosts = dropHosts(rules);
  const hostUrls = hosts.map((host) => host.url).join(" ");
  const [invited_, setInvited] = useState(false);
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const api = "/api" + dropPath(rules.id);

  useEffect(() => {
    let next: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(api, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) setUnavailable(data.error || "Drop checks are temporarily unavailable.");
        else { setState(data as DropState); setUnavailable(""); }
      } catch {
        if (controller.signal.aborted) return;
        setUnavailable("Drop checks are temporarily unavailable.");
      }
      next = setTimeout(load, 12_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(next); };
  }, [api, refresh]);

  // "Unlocked" is this app's reading of the proof; "Delivered" is the host's own server saying it now serves the
  // release (examples/drop-host answers /status.json). The two are shown apart because they are different claims.
  // Each host page is asked again every 12 seconds while this page is visible: a host checks the proof on its own
  // schedule, so its "serving" can arrive after this page's own counts have already cleared.
  const phaseNow = state?.phase;
  useEffect(() => {
    if (!phaseNow) return;
    let cancelled = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    const inflight = new Set<AbortController>();
    const ask = async (url: string) => {
      const controller = new AbortController();
      inflight.add(controller);
      const timer = setTimeout(() => controller.abort(), 8000);
      let value: "serving" | "failing" | "locked" | "unreachable";
      try {
        const response = await fetch(new URL("status.json", url), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("status");
        const data = (await response.json()) as { cleared?: unknown; serving?: unknown };
        // "serving" is the host page's own word that it can serve the release now; cleared alone is not delivery
        value = data.serving === true ? "serving" : data.cleared === true ? "failing" : "locked";
      } catch {
        value = "unreachable";
      } finally {
        clearTimeout(timer);
        inflight.delete(controller);
      }
      if (!cancelled) setHostSays((current) => (current[url] === value ? current : { ...current, [url]: value }));
    };
    const round = async () => {
      if (!document.hidden) await Promise.all(hostUrls.split(" ").map(ask));
      if (!cancelled) next = setTimeout(round, 12_000);
    };
    void round();
    return () => { cancelled = true; clearTimeout(next); inflight.forEach((controller) => controller.abort()); };
  }, [phaseNow, hostUrls]);

  // an entry is public once accepted, so the roster itself says whether this wallet is in; the stored note covers the gap
  useEffect(() => {
    if (!address) return;
    try {
      const saved = localStorage.getItem(receiptKey(rules.id, address));
      if (saved === "a" || saved === "b") setReceipt({ wallet: address.toLowerCase(), lane: saved });
    } catch { /* private mode */ }
  }, [address, rules.id]);

  const mine = address ? state?.entries.find((entry) => entry.wallet === address.toLowerCase()) : undefined;
  const joined = mine?.lane ?? (receipt?.wallet === address?.toLowerCase() ? receipt?.lane : undefined);
  const counts = state?.counts;
  const released = state?.phase === "released";
  const open = !!state && state.phase !== "expired" && !unavailable;
  const short_ = (key: DropLaneKey) => Math.max(0, rules.lanes[key].target - (counts?.[key] ?? 0));
  const waiting = DROP_LANES.filter((key) => short_(key) > 0);
  // the one action that moves a locked Drop: bring a holder to the group that is furthest from its target
  const needy = open && !released && waiting.length ? [...waiting].sort((x, y) => short_(y) - short_(x))[0] : undefined;
  const inviteLabel = needy ? "Invite " + (short_(needy) === 1 ? "one " + rules.lanes[needy].symbol + " holder" : short_(needy) + " " + rules.lanes[needy].symbol + " holders") : "";
  async function invite() {
    if (!needy) return;
    const url = rules.origin + dropPath(rules.id, needy);
    const text = rules.lanes[needy].name + " needs " + short_(needy) + " more to open " + hosts.map((host) => "“" + host.release.title + "”").join(" and ") + ". If you hold " + rules.lanes[needy].symbol + ", sign in here (no gas):";
    try {
      if (navigator.share) await navigator.share({ title: rules.title, text, url });
      else { await navigator.clipboard.writeText(text + " " + url); setInvited(true); }
    } catch { /* the share sheet was closed */ }
  }
  const left = state?.secondsPerBlock ? (rules.expiresAtBlock - state.head) * state.secondsPerBlock : null;
  const status = unavailable ? "Unavailable" : !state ? "Checking Base" : released ? "Released" : state.phase === "expired" ? "Expired" : "Open";
  const headline = !state ? "Reading the Drop"
    : released ? "Both groups showed up. The release is open."
    : state.phase === "expired" ? "The Drop expired before both groups reached their targets."
    : "Locked. Still needed: " + waiting.map((key) => short_(key) + " more from " + rules.lanes[key].name).join(", ") + ".";

  async function submit() {
    if (!open || !address || !lane || !consent || pending || joined) return;
    setMessage("");
    setPending("Waiting for your wallet…");
    let signed = false;
    try {
      if (chainId !== rules.chainId) await switchChainAsync({ chainId: rules.chainId });
      const signature = await signMessageAsync({ account: address, message: dropCheckInMessage(rules, address, lane) });
      signed = true;
      setPending("Checking your holding at the snapshot…");
      const response = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet: address, lane, signature }) });
      const data = await response.json();
      if (!response.ok) return void setMessage(data.error || "The entry could not be saved.");
      setReceipt({ wallet: address.toLowerCase(), lane });
      try { localStorage.setItem(receiptKey(rules.id, address), lane); } catch { /* this visit only */ }
      setRefresh((value) => value + 1);
    } catch {
      setMessage(signed ? "Couldn't reach the Drop. Try again." : "The wallet signature didn't complete. Try again on Base.");
    } finally {
      setPending("");
    }
  }

  async function verify() {
    if (!state) return;
    setReplay("loading");
    try {
      const [{ cupClient, CUP_PUBLIC_RPC }, { verifyDropProof }] = await Promise.all([import("@/lib/cups/chain"), import("@/lib/drops/verify")]);
      setReplay(await verifyDropProof(cupClient(CUP_PUBLIC_RPC), state));
    } catch {
      setReplay("error");
    }
  }

  return (
    <>
      <section className="cup-arena" aria-labelledby="drop-state">
        <div className="cup-arena-head">
          <div>
            <p className="cup-kicker cup-status" role="status" data-phase={released ? "final" : state?.phase === "open" && !unavailable ? "open" : "unknown"}>{status}</p>
            <h2 id="drop-state">{headline}</h2>
          </div>
          <p className="cup-deadline">
            <b>{released ? "Opened by the last entry" : state?.phase === "expired" ? "No more entries" : left !== null ? "Entries close in about " + span(left) : "Entries close at the block below"}</b>
            <span>Base block #{format(rules.expiresAtBlock)}</span>
          </p>
        </div>

        <div className="drop-releases" data-hosts={hosts.length}>
          {hosts.map((host, i) => {
            const says = hostSays[host.url];
            return (
              <div className="drop-release" data-open={released} key={host.url}>
                <div>
                  <p className="cup-kicker">{host.name} commits</p>
                  <h3>{host.release.title}</h3>
                  <p>{released ? "Both targets are met. This host's own page checks the proof and serves the release." : hosts.length > 1 ? "Locked until both groups reach their targets. The same check-ins open both releases." : "It stays locked until both groups reach their own target. One group overflowing does not open it."}</p>
                </div>
                <div className="drop-release-actions">
                  {needy && i === 0 && <button className="cup-action" type="button" onClick={() => void invite()}>{invited_ ? "Invite copied" : inviteLabel}</button>}
                  <a className={needy ? "cup-quiet" : "cup-action"} href={host.url} target="_blank" rel="noreferrer">{released ? "Open the release ↗" : "See this host's page ↗"}</a>
                </div>
                <ol className="drop-steps" aria-label={"Release status, " + host.name}>
                  <li data-done="true"><b>Committed</b>{host.name} published the release and the rules.</li>
                  <li data-done={released}><b>Unlocked</b>{released ? "Both groups reached their targets in this proof." : "Waiting for both groups."}</li>
                  <li data-done={says === "serving"}><b>Delivered</b>{says === "serving" ? "This host's page checked the proof itself and is serving the release." : says === "failing" ? "This host's page cleared the proof but cannot serve the release yet." : says === "locked" ? "This host's page has checked and is still locked." : says === "unreachable" ? "This host's page did not answer a status check." : "Asking this host's page."}</li>
                </ol>
              </div>
            );
          })}
        </div>

        <div className="cup-stands">
          {DROP_LANES.map((key) => {
            const l = rules.lanes[key];
            const have = counts?.[key] ?? 0;
            const met = have >= l.target;
            return (
              <article key={key} className="cup-side" data-team={key === "a" ? "blue" : "amber"} data-selected={lane === key && !joined}>
                {met && <span className="cup-won">Target met</span>}
                <h3>{l.name}</h3>
                <p className="cup-score">{counts ? have : "–"}<small> of {l.target}</small></p>
                <p className="cup-kicker">wallets that held {l.symbol} at the snapshot{rules.aave ? ", Aave collateral included" : ""}</p>
                <div className="drop-meter" aria-hidden="true"><i style={{ width: Math.min(100, (have / l.target) * 100) + "%" }} /></div>
                <div className="cup-side-actions">
                  {open && !joined && (
                    <button type="button" className="cup-action" aria-pressed={lane === key} disabled={!!pending} onClick={() => { setLane(key); setConsent(false); setMessage(""); }}>
                      {lane === key ? "Group selected" : "Join " + l.name}
                    </button>
                  )}
                  <CopyLink url={rules.origin + dropPath(rules.id, key)} label="Copy invite link" />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {unavailable && <p className="cup-panel" role="alert">{unavailable} <button type="button" className="cup-quiet" onClick={() => setRefresh((value) => value + 1)}>Check again</button></p>}
      {joined && <p className="cup-receipt" role="status">✓ This wallet is in <strong>{rules.lanes[joined].name}</strong>. {released ? "The release is open." : "Send the invite link to bring the next holder."}</p>}

      {open && lane && !joined && (
        <section className="cup-panel cup-check-in" aria-label="Join a group">
          <div>
            <h2>Join {rules.lanes[lane].name}</h2>
            <p>Joining is a signed message, not a transaction: it costs nothing and moves nothing.</p>
          </div>
          <ol className="cup-need">
            <li><b>Held $1 or more of {rules.lanes[lane].symbol}</b>{rules.aave ? "In this wallet, or supplied as collateral on Aave V4, or both together," : "In this wallet"} at Base block #{format(rules.snapshotBlock)}, which has already passed. Buying now does not count.</li>
            <li><b>Sign one message</b>It names the Drop, your group and your wallet. No gas, no approval.</li>
            <li><b>Published as proof</b>Your wallet, group and signature go into the public proof the host checks. One group per wallet.</li>
          </ol>
          {address ? (
            <>
              <label className="cup-consent">
                <input type="checkbox" checked={consent} disabled={!!pending} onChange={(event) => setConsent(event.target.checked)} />
                <span>Publish my wallet address, group and signature in this Drop's public proof.</span>
              </label>
              <button className="cup-action" type="button" disabled={!consent || !!pending} onClick={() => void submit()}>{pending || "Sign and join"}</button>
            </>
          ) : <ConnectButton />}
          {message && <p className="cup-feedback" role="alert">{message}</p>}
        </section>
      )}

      <section className="cup-panel cup-rules" aria-labelledby="drop-proof">
        <h2 id="drop-proof">Check it yourself</h2>
        <p>The app collects the signed entries. Anyone, and the host's own server, can re-read every holding from Base and re-check every signature. It shows that these wallets held the stock and signed; two wallets can still be one person.</p>
        <dl>
          <div><dt>Holdings read at</dt><dd><a href={DROP_EXPLORER + "/block/" + rules.snapshotHash}>#{format(rules.snapshotBlock)} ↗</a><small>fixed before any entry</small></dd></div>
          <div><dt>Counts</dt><dd>{rules.aave ? "Wallet + Aave V4" : "Wallet balance"}<small>{rules.aave ? "stock supplied as collateral counts" : "of each group's stock"}</small></dd></div>
          <div><dt>Entries</dt><dd>{state ? state.entries.length + " of " + rules.capacity : "…"}<small>wallets, one group each</small></dd></div>
          <div><dt>Host</dt><dd>{hosts.map((host) => host.name).join(" and ")}<small>{state?.hostSigned === true ? "signed this manifest" : state?.hostSigned === false ? "signature does not verify" : "manifest not signed by a wallet"}</small></dd></div>
          {hosts.map((host) => (
            <div key={host.url}><dt>Release digest{hosts.length > 1 ? ", " + host.name : ""}</dt><dd title={host.release.digest}>{host.release.digest.slice(0, 10)}…<small>of the committed item</small></dd></div>
          ))}
        </dl>
        <div className="cup-proof-actions">
          <button className="cup-action" type="button" disabled={!state || replay === "loading"} onClick={() => void verify()}>{replay === "loading" ? "Reading Base…" : "Replay on Base"}</button>
          <a className="cup-quiet" href={api}>Open proof JSON ↗</a>
          <CopyLink url={rules.origin + dropPath(rules.id)} label="Copy Drop link" />
        </div>
        {replay !== "idle" && replay !== "loading" && (
          <p className="cup-feedback" role="status">
            {replay === "error" ? "The public Base node couldn't replay the proof. Try again shortly."
              : replay.ok ? "Base agrees: " + replay.counts.a + " and " + replay.counts.b + " valid wallets. " + (replay.cleared ? "Both targets are met." : "The release is still locked.")
              : "The replay found a problem: " + replay.problems.slice(0, 3).join(" ")}
          </p>
        )}
        {!!state?.entries.length && (
          <details className="cup-roster">
            <summary>Signed entries ({state.entries.length})</summary>
            <ul>
              {state.entries.map((entry) => (
                <li key={entry.wallet}>
                  <a href={DROP_EXPLORER + "/address/" + entry.wallet} title={entry.wallet}>{short(entry.wallet)} ↗</a>
                  <span>{rules.lanes[entry.lane].name}</span>
                  <span>${((Number(entry.valueUsdMicros) + Number(entry.aaveValueUsdMicros ?? 0)) / 1e6).toFixed(2)} held{Number(entry.aaveValueUsdMicros ?? 0) > 0 ? " (Aave $" + (Number(entry.aaveValueUsdMicros) / 1e6).toFixed(2) + ")" : ""}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
