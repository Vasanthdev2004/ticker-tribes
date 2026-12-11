import type { Metadata } from "next";
import { configuredCups } from "@/lib/cups/config";
import { cupPath } from "@/lib/cups/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Cups | Ticker Tribes",
  description: "Two communities rally around the same tokenized stock on Base.",
};

export default function CupsPage() {
  const cups = configuredCups();
  return (
    <div className="cup-wrap cup-list">
      <section className="cup-hero">
        <p className="cup-kicker">Ticker Tribes</p>
        <h1>Cups</h1>
        <p>Two communities. One Base stock. The team with the most qualifying wallets at the closing block wins.</p>
      </section>
      {cups.length ? (
        <ul className="cup-events">
          {cups.map((cup) => (
            <li key={cup.id}>
              <a href={cupPath(cup.id)}>
                <span className="cup-kicker">{cup.symbol} on Base</span>
                <strong>{cup.title}</strong>
                <span>{cup.teams.blue} vs. {cup.teams.amber}</span>
                <span className="cup-kicker">Closing block #{cup.closesAtBlock.toLocaleString("en-US")}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="cup-panel">No Cups are scheduled yet. <a href="/war">Open the Weekend War</a></p>}
    </div>
  );
}
