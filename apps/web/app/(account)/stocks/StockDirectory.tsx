"use client";

import { useEffect, useRef, useState } from "react";
import { searchStocks, type Ballot, type Order, type Stock, type View } from "@/lib/stocks/directory";

const PAGE = 20;
const api = "/api/stocks/votes";
type Props = {
  stocks: Stock[];
  catalogAvailable: boolean;
  registryAvailable: boolean;
  initialQuery: string;
  initialView: View;
  initialOrder: Order;
};

function Logo({ stock }: { stock: Stock }) {
  const [failed, setFailed] = useState(false);
  return <span className="stocks-logo" aria-hidden="true">
    {stock.icon && !failed
      ? <img src={stock.icon} alt="" width="32" height="32" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : stock.symbol.slice(0, -1).slice(0, 3)}
  </span>;
}

function Arrow() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
    <path d="M3 8h10M8 3l5 5-5 5" />
  </svg>;
}

export function StockDirectory({ stocks, initialQuery, initialView, initialOrder, catalogAvailable, registryAvailable }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [view, setView] = useState(initialView);
  const [order, setOrder] = useState(initialOrder);
  const [limit, setLimit] = useState(PAGE);
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const selected = stocks.find(s => s.address === ballot?.choice);
  const results = searchStocks(stocks, query, view, order, ballot);
  const counts = {
    all: stocks.length,
    active: stocks.filter(s => s.status === "active").length,
    upcoming: stocks.filter(s => s.status === "upcoming").length,
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch(api, { cache: "no-store", signal: controller.signal })
      .then(async r => {
        if (!r.ok) throw new Error();
        const data: Ballot = await r.json();
        if (!controller.signal.aborted) setBallot(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Voting is temporarily unavailable.");
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey ||
        (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable],dialog")) return;
      event.preventDefault();
      search.current?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  // Keep links shareable without issuing a server navigation for every keystroke.
  useEffect(() => {
    const url = new URL(location.href);
    const change = (key: string, value: string) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    change("q", query.trim());
    change("view", view === "all" ? "" : view);
    change("sort", order === "featured" ? "" : order);
    if (url.href !== location.href) history.replaceState(null, "", url.href);
  }, [query, view, order]);

  async function vote(stock: Stock | null) {
    if (saving || !ballot) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice: stock?.address ?? null }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || "Could not save your vote. Please try again.");
        return;
      }
      setBallot(data);
      setNotice(stock ? "You voted for " + stock.symbol + "." : "Your vote was removed.");
    } catch {
      setError("Could not confirm your vote. Refresh to check before trying again.");
    } finally {
      setSaving(false);
    }
  }

  const tabs = [["all", "All stocks"], ["active", "Active armies"], ["upcoming", "Upcoming"]] as const;
  return <div className="stocks wallet-wrap wrap">
    <div className="stocks-intro">
      <div>
        <h1>Explore stocks</h1>
        <p className="wallet-lead">Join an active army or vote for the next one on Base.</p>
      </div>
      <div role="search" className="stocks-find">
        <label htmlFor="stock-search">Find a stock</label>
        <div className="stocks-search">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
          <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
        </svg>
        <input id="stock-search" ref={search} type="search" autoComplete="off"
          value={query} maxLength={100} placeholder="Company, ticker or contract"
          onChange={e => { setQuery(e.target.value); setLimit(PAGE); }} />
        {query
          ? <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); setLimit(PAGE); search.current?.focus(); }}>×</button>
          : <kbd aria-hidden="true">/</kbd>}
        </div>
      </div>
    </div>
    {!catalogAvailable && <p className="stocks-warning">Coinbase’s full list is unavailable. Showing the stocks configured here.</p>}
    {!registryAvailable && <p className="stocks-warning">Army status is unavailable. Some actions are paused until the registry reconnects.</p>}
    <div className="stocks-tools">
      <div role="group" aria-label="Filter stocks" className="stocks-tabs">
        {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key}
          onClick={() => { setView(key); setLimit(PAGE); }}>
          {label}<span>{key === "active" && !registryAvailable ? "—" : counts[key]}</span>
        </button>)}
      </div>
      <label className="stocks-order">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18"><path d="M2 4h14M2 9h9M2 14h4" /></svg>
        <select aria-label="Sort stocks" value={order} onChange={e => { setOrder(e.target.value as Order); setLimit(PAGE); }}>
          <option value="featured">Featured</option>
          <option value="votes" disabled={!ballot}>Most votes</option>
          <option value="name">Company A–Z</option>
        </select>
      </label>
    </div>
    <div className="stocks-meta">
      <span aria-live="polite">{query.trim() ? results.length + (results.length === 1 ? " result" : " results") : "One vote per browser. Change it anytime."}</span>
      {ballot?.choice && <button type="button" disabled={saving} onClick={() => vote(null)} aria-label={"Withdraw your vote" + (selected ? " for " + selected.symbol : "")}>
        {selected ? "Your vote · " + selected.symbol : "Withdraw previous vote"} <span aria-hidden="true">×</span>
      </button>}
    </div>
    <div role="status" className="sr-only">{notice}</div>
    {error && <p className="stocks-warning" role="alert">{error} {!ballot && <button onClick={() => { setError(""); setRetry(n => n + 1); }}>Retry</button>}</p>}
    <div className="stocks-row stocks-columns" aria-hidden="true">
      <span>Stock</span><span>Army status</span><span>Community</span><span>Action</span>
    </div>
    <ul aria-label="Stocks on Base">
      {results.slice(0, limit).map(s => {
        const voted = s.status === "upcoming" && s.address === ballot?.choice;
        const n = ballot?.counts[s.address] ?? 0;
        const candidate = s.status === "upcoming";
        const status = s.shortlisted ? "Shortlisted" : ({
          active: "Active", upcoming: "Upcoming", closed: "Paused", unavailable: "Unconfirmed",
        })[s.status];
        return <li key={s.address} className="stocks-row stocks-entry" data-picked={voted || undefined}>
          <a className="stocks-name" href={"https://basescan.org/token/" + s.address} target="_blank" rel="noreferrer"
            aria-label={s.name + " (" + s.symbol + ") contract on BaseScan, opens a new tab"}>
            <Logo stock={s} />
            <span><strong>{s.symbol}</strong><span>{s.name}</span></span>
          </a>
          <span className="stocks-state" data-state={s.shortlisted ? "shortlist" : s.status}>
            {s.shortlisted && <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M3 14V2h10l-2 3.5 2 3.5H3" /></svg>}
            {status}
          </span>
          <span className="stocks-count">{candidate
            ? (ballot ? n.toLocaleString("en-US") + (n === 1 ? " vote" : " votes") : "—")
            : s.holders == null ? "—" : s.holders.toLocaleString("en-US") + (s.holders === 1 ? " active holder" : " active holders")}</span>
          {s.army ? <a className="stocks-action" href={"/army/" + s.army} aria-label={"View " + s.army + " army"}>
            View army <Arrow />
          </a> : candidate ? <button type="button" className="stocks-action" disabled={saving || !ballot}
            aria-pressed={voted} onClick={() => vote(voted ? null : s)}
            aria-label={voted ? "Withdraw vote for " + s.symbol : "Vote for " + s.symbol}>
            <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
              <path d={voted ? "M3 8l3.5 3.5L13 5" : "M8 13V3M3 8l5-5 5 5"} />
            </svg>{voted ? "Voted" : "Vote"}
          </button> : <span className="stocks-disabled">Paused</span>}
        </li>;
      })}
    </ul>
    {!results.length && <div className="stocks-empty">
      <h2>{query ? "No matching stocks" : "No stocks in this view"}</h2>
      <button onClick={() => { setView("all"); setQuery(""); setLimit(PAGE); search.current?.focus(); }}>Show all stocks</button>
    </div>}
    {results.length > limit && <div className="stocks-more">
      <button type="button" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(results.length - limit, PAGE)} more</button>
      <span>{limit} of {results.length} stocks</span>
    </div>}
    <p className="stocks-source">The <a href="https://docs.base.org/sdks/tokenized-stocks/api-reference/list-tokenized-stocks">Coinbase catalog</a> includes stocks with no circulating supply.
      {" "}Upcoming stocks can receive votes. Shortlisted stocks have price feeds and pools checked by Ticker Tribes.
      {" "}Only active armies are open for enlistment.</p>
  </div>;
}
