import type { Metadata } from "next";
import { StockLabel } from "@/components/cups/StockLabel";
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
        <h1>Stockholder Cups</h1>
        <p>Two teams compete over one stock on Base. The team with the most checked-in wallets holding at least $1 at the closing block wins.</p>
      </section>
      {cups.length ? (
        <ul className="cup-events">
          {cups.map((cup) => (
            <li key={cup.id}>
              <a href={cupPath(cup.id)}>
                <StockLabel ticker={cup.ticker} symbol={cup.symbol} />
                <strong>{cup.title}</strong>
                <span className="cup-versus"><span>{cup.teams.blue}</span> <i>vs</i> <span>{cup.teams.amber}</span></span>
                <span className="cup-kicker">Closes at Base block #{cup.closesAtBlock.toLocaleString("en-US")}</span>
                <span className="cup-event-link">View Cup <span aria-hidden="true">→</span></span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="cup-panel">No Cups are scheduled yet. <a href="/war">Open the Weekend War</a></p>}
      <ol className="cup-how" aria-label="How Cups work">
        <li><b>Pick a team</b>Open a Cup and choose which side to back.</li>
        <li><b>Sign a check-in</b>Sign one message with the wallet that holds the stock. There’s no transaction or fee.</li>
        <li><b>Hold at the close</b>Each qualifying wallet scores one point. Anyone can replay the result on Base.</li>
      </ol>
    </div>
  );
}
