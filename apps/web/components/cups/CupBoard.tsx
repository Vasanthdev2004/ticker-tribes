"use client";

import { useEffect, useState } from "react";
import { useAccount, useSignMessage, useSwitchChain } from "wagmi";
import { ConnectButton } from "../ConnectButton";
import {
  checkInMessage, CUP_EXPLORER, CUP_SIDES, cupHeadline, cupPath,
  type CupResult, type CupRules, type CupSide, type CupState,
} from "@/lib/cups/rules";

const format = (height: number) => height.toLocaleString("en-US");

/** "2 h 10 min", "45 min", "3 d 4 h": a rough span, never to the second (the block rate drifts). */
function span(seconds: number) {
  const m = Math.max(1, Math.round(Math.abs(seconds) / 60));
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  if (h < 48) return h + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
  return Math.floor(h / 24) + " d" + (h % 24 ? " " + (h % 24) + " h" : "");
}

/** When a block height falls, estimated from the last seen head and the measured block rate; null if unknown. */
function estimate(state: CupState | null, height: number) {
  if (!state || state.head === undefined || !state.headAt || !state.secondsPerBlock) return null;
  const seconds = (height - state.head) * state.secondsPerBlock;
  const at = new Date((state.headAt + seconds) * 1000);
  const when = at.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return { seconds, text: seconds >= 0 ? "in about " + span(seconds) : "about " + span(seconds) + " ago", when };
}

const receiptKey = (id: string, wallet: string) => "tickertribes:cup:" + id + ":" + wallet.toLowerCase();
const addressLink = (address: string) => CUP_EXPLORER + "/address/" + address;

function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  return (
    <div className="cup-copy">
      <button className="cup-quiet" type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        } catch {
          setManual(true);
        }
      }}>{copied ? "Link copied" : label}</button>
      {manual && <input aria-label={label} readOnly value={url} onFocus={(event) => event.target.select()} />}
    </div>
  );
}

export function CupBoard({ rules, invited }: { rules: CupRules; invited?: CupSide }) {
  const [state, setState] = useState<CupState | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [side, setSide] = useState<CupSide | undefined>(invited);
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<{ wallet: string; side: CupSide } | null>(null);
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const api = "/api" + cupPath(rules.id);

  // a check-in made earlier in this browser is remembered, so a returning supporter sees it, not the form again
  useEffect(() => {
    if (!address) return;
    try {
      const saved = localStorage.getItem(receiptKey(rules.id, address));
      if (saved === "blue" || saved === "amber") setReceipt({ wallet: address.toLowerCase(), side: saved });
    } catch {
      // private mode: the receipt then lasts for this visit only
    }
  }, [address, rules.id]);

  const final = state?.phase === "final";
  useEffect(() => {
    if (final) return;
    let next: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(api, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: CupState = await response.json();
        if (controller.signal.aborted) return;
        setState(data);
        setUnavailable(false);
        if (data.phase === "final") return;
      } catch {
        if (controller.signal.aborted) return;
        setUnavailable(true);
      }
      next = setTimeout(load, 12_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(next); };
  }, [api, final, refresh]);

  const open = state?.phase === "open" && !unavailable;
  const result = state?.result;
  const counts = result?.counts ?? state?.checkedIn;
  const joined = receipt?.wallet === address?.toLowerCase() ? receipt?.side : undefined;
  const status = unavailable ? "Cup checks temporarily unavailable"
    : !state ? "Checking Base"
    : state.phase === "scheduled" ? "Scheduled"
    : state.phase === "open" ? "Check-ins open"
    : state.phase === "settling" ? "Waiting for Base finality"
    : "Final result";
  const title = result ? cupHeadline(rules, result.counts) : "Cup scoreboard";
  const blockText = "Base block #" + format(rules.closesAtBlock);
  const phase = unavailable || !state ? "unknown" : state.phase;
  const opens = estimate(state, rules.opensAtBlock);
  const closes = estimate(state, rules.closesAtBlock);
  const deadline = result
    ? "Scored " + new Date(result.blockTimestamp * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC"
    : state?.phase === "scheduled" ? "Opens " + (opens?.text ?? "at block #" + format(rules.opensAtBlock))
    : state?.phase === "settling" ? "Closed. Waiting for the result"
    : "Closes " + (closes?.text ?? "at the block below");
  const total = (counts?.blue ?? 0) + (counts?.amber ?? 0);
  const winner = result && result.counts.blue !== result.counts.amber ? (result.counts.blue > result.counts.amber ? "blue" : "amber") : undefined;
  const windowDone = state?.phase === "open" && state.head !== undefined
    ? Math.min(100, Math.max(0, ((state.head - rules.opensAtBlock) / (rules.closesAtBlock - rules.opensAtBlock)) * 100))
    : null;

  async function submit() {
    if (!open || !address || !side || !consent || pending || joined) return;
    setMessage("");
    setPending("Waiting for your wallet…");
    let signed = false;
    try {
      if (chainId !== rules.chainId) await switchChainAsync({ chainId: rules.chainId });
      const signature = await signMessageAsync({ account: address, message: checkInMessage(rules, address, side) });
      signed = true;
      setPending("Checking your holding…");
      const response = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: address, side, signature }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Check-in could not be saved.");
        return;
      }
      setReceipt({ wallet: address.toLowerCase(), side });
      try { localStorage.setItem(receiptKey(rules.id, address), side); } catch { /* remembered for this visit only */ }
      setRefresh((value) => value + 1);
    } catch {
      setMessage(signed ? "Couldn't contact the Cup. Try checking in again." : "Wallet signature didn't complete. Try again on Base.");
    } finally {
      setPending("");
    }
  }

  return (
    <>
      <section className="cup-arena" aria-labelledby="cup-score">
        <div className="cup-arena-head">
          <div>
            <p className="cup-kicker cup-status" role="status" data-phase={phase}>{status}</p>
            <h2 id="cup-score">{title}</h2>
          </div>
          <p className="cup-deadline"><b>{deadline}</b><span>{blockText}</span></p>
        </div>
        <div className="cup-stands">
          {CUP_SIDES.map((team) => (
            <article key={team} className="cup-side" data-team={team} data-selected={side === team}>
              {winner === team && <span className="cup-won">Winner</span>}
              <h3>{rules.teams[team]}</h3>
              <p className="cup-score">{counts?.[team] ?? "–"}</p>
              <p className="cup-kicker">{result ? "Qualifying wallets" : "Checked-in wallets"}</p>
              <div className="cup-side-actions">
                {open && !joined && (
                  <button type="button" className="cup-action" aria-pressed={side === team} disabled={!!pending} onClick={() => {
                    setSide(team);
                    setConsent(false);
                    setMessage("");
                  }}>{side === team ? "Team selected" : "Back " + rules.teams[team]}</button>
                )}
                {!result && <CopyLink url={rules.origin + cupPath(rules.id, team)} label="Copy invite link" />}
              </div>
            </article>
          ))}
        </div>
        {total > 0 && counts && (
          <div className="cup-split" role="img" aria-label={rules.teams.blue + " " + counts.blue + ", " + rules.teams.amber + " " + counts.amber}>
            <i style={{ width: (counts.blue / total) * 100 + "%" }} /><i style={{ width: (counts.amber / total) * 100 + "%" }} />
          </div>
        )}
      </section>
      {joined && <p className="cup-receipt" role="status">✓ Checked in for <strong>{rules.teams[joined]}</strong>. {result ? "Your wallet is in the public result." : "Your point is decided at the closing block."}</p>}
      {open && side && !joined && (
        <section className="cup-panel cup-check-in" aria-label="Wallet check-in">
          <div>
            <h2>Check in for {rules.teams[side]}</h2>
            <p>A check-in is a signed message, not a transaction: it costs nothing and moves nothing.</p>
          </div>
          <ol className="cup-need">
            <li><b>Hold $1 or more of {rules.symbol}</b>In this wallet on Base, now and still at the closing block.</li>
            <li><b>Sign one message</b>It names the Cup, your team and your wallet. No gas, no approval.</li>
            <li><b>Score at the close</b>Your wallet, team and signature are published with the result, so anyone can check it.</li>
          </ol>
          {address ? (
            <>
              <label className="cup-consent">
                <input type="checkbox" checked={consent} disabled={!!pending} onChange={(event) => setConsent(event.target.checked)} />
                <span>Publish my wallet address, team and signature in the public result.</span>
              </label>
              <button className="cup-action" type="button" disabled={!consent || !!pending} onClick={() => void submit()}>
                {pending || "Sign check-in"}
              </button>
            </>
          ) : <ConnectButton />}
          {message && <p className="cup-feedback" role="alert">{message}</p>}
        </section>
      )}
      <section className="cup-panel cup-rules" aria-labelledby="cup-rules">
        <h2 id="cup-rules">{result ? "Verify the result" : "Cup rules"}</h2>
        {result ? <Proof rules={rules} result={result} api={api} /> : (
          <>
            <p>Each wallet can check in for one team. It earns one point if it holds at least $1 of {rules.symbol} at the closing block. Check-ins and final points are counted separately.</p>
            <dl>
              <div><dt>Opens</dt><dd>{opens ? opens.when : "Block #" + format(rules.opensAtBlock)}<small>{opens ? opens.text + " · " : ""}#{format(rules.opensAtBlock)}</small></dd></div>
              <div><dt>Closes</dt><dd>{closes ? closes.when : "Block #" + format(rules.closesAtBlock)}<small>{closes ? closes.text + " · " : ""}#{format(rules.closesAtBlock)}</small></dd></div>
              <div><dt>Stock</dt><dd>{rules.symbol}<small>$1 or more to score</small></dd></div>
              <div><dt>Places</dt><dd>{state ? total + " of " + rules.capacity : rules.capacity}<small>wallets checked in</small></dd></div>
              {state?.head !== undefined && <div><dt>Base is at</dt><dd>#{format(state.head)}<small>the block decides, times are estimates</small></dd></div>}
            </dl>
            {windowDone !== null && <div className="cup-window" role="img" aria-label={"Check-in window " + Math.round(windowDone) + "% elapsed"}><i style={{ width: windowDone + "%" }} /></div>}
            {state?.phase === "settling" && <p>Check-ins are closed. The result appears when the closing block is final and every holding has been checked.</p>}
            {unavailable && <button type="button" className="cup-quiet" onClick={() => setRefresh((value) => value + 1)}>Check again</button>}
          </>
        )}
      </section>
    </>
  );
}

function Proof({ rules, result, api }: { rules: CupRules; result: CupResult; api: string }) {
  const [replay, setReplay] = useState<"idle" | "loading" | "matched" | "mismatch" | "error">("idle");
  const checked = result.points.length;
  const qualified = result.counts.blue + result.counts.amber;
  async function verify() {
    setReplay("loading");
    try {
      const { cupClient, CUP_PUBLIC_RPC, scoreCup } = await import("@/lib/cups/chain");
      const actual = await scoreCup(cupClient(CUP_PUBLIC_RPC), rules, result.points);
      const matches = actual.blockHash === result.blockHash && actual.blockTimestamp === result.blockTimestamp &&
        actual.rulesHash === result.rulesHash && CUP_SIDES.every((side) => actual.counts[side] === result.counts[side]) &&
        new Set(result.points.map(({ wallet }) => wallet.toLowerCase())).size === result.points.length &&
        actual.points.every((point, i) => {
          const expected = result.points[i];
          return point.wallet === expected.wallet && point.rawBalance === expected.rawBalance &&
            point.valueUsdMicros === expected.valueUsdMicros && point.point === expected.point;
        });
      setReplay(matches ? "matched" : "mismatch");
    } catch {
      setReplay("error");
    }
  }
  return (
    <>
      <p>{qualified} of {checked} checked-in wallets qualified. The app collects the signed roster. Base records the holdings used for the score.</p>
      <dl>
        <div><dt>Closing block</dt><dd><a href={CUP_EXPLORER + "/block/" + result.blockHash}>#{format(rules.closesAtBlock)} ↗</a></dd></div>
        <div><dt>Snapshot time</dt><dd><time dateTime={new Date(result.blockTimestamp * 1000).toISOString()}>
          {new Date(result.blockTimestamp * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC
        </time></dd></div>
        <div><dt>Stock registry</dt><dd><a href={addressLink(rules.registry)}>TribeRegistry ↗</a></dd></div>
      </dl>
      <div className="cup-proof-actions">
        <button className="cup-action" type="button" disabled={replay === "loading"} onClick={() => void verify()}>
          {replay === "loading" ? "Reading Base…" : "Replay holdings on Base"}
        </button>
        <a className="cup-quiet" href={api}>Open proof JSON ↗</a>
        <CopyLink url={rules.origin + cupPath(rules.id)} label="Copy result link" />
      </div>
      {replay !== "idle" && replay !== "loading" && (
        <p className="cup-feedback" role="status">
          {replay === "matched" ? "The closing block and every wallet's score match Base."
            : replay === "mismatch" ? "The published score differs from the Base replay."
            : "The public Base node couldn't replay the holdings. Try again shortly."}
        </p>
      )}
      {checked > 0 && (
        <details className="cup-roster">
          <summary>Signed roster ({checked})</summary>
          <ul>
            {result.points.map((entry) => (
              <li key={entry.wallet}>
                <a href={addressLink(entry.wallet)} title={entry.wallet}>{entry.wallet.slice(0, 8)}…{entry.wallet.slice(-6)} ↗</a>
                <span>{rules.teams[entry.side]}</span>
                <span>{entry.point ? "1 point" : "Below $1"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
