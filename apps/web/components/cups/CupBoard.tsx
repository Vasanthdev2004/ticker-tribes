"use client";

import { useEffect, useState } from "react";
import { useAccount, useSignMessage, useSwitchChain } from "wagmi";
import { ConnectButton } from "../ConnectButton";
import {
  checkInMessage, CUP_EXPLORER, CUP_SIDES, cupHeadline, cupPath,
  type CupResult, type CupRules, type CupSide, type CupState,
} from "@/lib/cups/rules";

const format = (height: number) => height.toLocaleString("en-US");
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
            <p className="cup-kicker cup-status" role="status">{status}</p>
            <h2 id="cup-score">{title}</h2>
          </div>
          <p className="cup-deadline">{result ? "Scored at" : "Closes at"} <span>{blockText}</span></p>
        </div>
        <div className="cup-stands">
          {CUP_SIDES.map((team) => (
            <article key={team} className="cup-side" data-team={team} data-selected={side === team}>
              <h3>{rules.teams[team]}</h3>
              <p className="cup-score">{counts?.[team] ?? "–"}</p>
              <p className="cup-kicker">{result ? "Qualifying wallets" : "Checked-in wallets"}</p>
              {open && !joined && (
                <button type="button" className="cup-action" aria-pressed={side === team} disabled={!!pending} onClick={() => {
                  setSide(team);
                  setConsent(false);
                  setMessage("");
                }}>{side === team ? "Team selected" : "Back " + rules.teams[team]}</button>
              )}
              <CopyLink url={rules.origin + cupPath(rules.id, team)} label={"Copy " + rules.teams[team] + " invite"} />
            </article>
          ))}
        </div>
      </section>
      {joined && <p className="cup-receipt" role="status">✓ Checked in for <strong>{rules.teams[joined]}</strong>. {result ? "Your wallet is in the public result." : "Your point is decided at the closing block."}</p>}
      {open && side && !joined && (
        <section className="cup-panel cup-check-in" aria-label="Wallet check-in">
          <div>
            <h2>Check in for {rules.teams[side]}</h2>
            <p>Hold at least $1 of {rules.symbol} in your Base wallet. Signing authorizes your check-in. No transaction or fee.</p>
          </div>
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
              <div><dt>Opens</dt><dd>#{format(rules.opensAtBlock)}</dd></div>
              <div><dt>Closes</dt><dd>#{format(rules.closesAtBlock)}</dd></div>
              {state?.head !== undefined && <div><dt>Last seen Base block</dt><dd>#{format(state.head)}</dd></div>}
              <div><dt>Capacity</dt><dd>{rules.capacity} wallets</dd></div>
            </dl>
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
