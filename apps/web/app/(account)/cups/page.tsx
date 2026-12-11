import type { Metadata } from "next";
import { configuredCups } from "@/lib/cups/config";
import { cupPath } from "@/lib/cups/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Cups | Ticker Tribes",
  description: "Two communities rally around the same tokenized stock on Base.",
};

export default function CupsPage() {
  let cups: ReturnType<typeof configuredCups> = [];
  try {
    cups = configuredCups();
  } catch (error) {
    // a malformed TICKER_CUPS shows as "none scheduled" here; the Cup's own page and API still report it
    console.error("[cups]", error instanceof Error ? error.message : "invalid configuration");
  }
  return (
    <div className="cup-wrap cup-list">
      <section className="cup-hero">
        <p className="cup-kicker">Ticker Tribes</p>
        <h1>Stockholder Cups</h1>
        <p>Two communities, one stock on Base. The team with more wallets holding $1 or more at the closing block wins.</p>
      </section>
      {cups.length ? (
        <ul className="cup-events">
          {cups.map((cup) => (
            <li key={cup.id}>
              <a href={cupPath(cup.id)}>
                <span className="cup-kicker">{cup.symbol} on Base</span>
                <strong>{cup.title}</strong>
                <span className="cup-versus">{cup.teams.blue} <i>vs</i> {cup.teams.amber}</span>
                <span className="cup-kicker">Closes at Base block #{cup.closesAtBlock.toLocaleString("en-US")}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="cup-panel">No Cups are scheduled yet. <a href="/war">Open the Weekend War</a></p>}
      <ol className="cup-how">
        <li><b>Pick a team</b>Open a Cup from its invite link and choose the side you back.</li>
        <li><b>Sign a check-in</b>One signed message from the wallet that holds the stock. No transaction, no fee.</li>
        <li><b>Hold at the close</b>Every checked-in wallet still holding $1 or more at the closing block scores one point. Anyone can replay the result from Base.</li>
      </ol>
    </div>
  );
}
