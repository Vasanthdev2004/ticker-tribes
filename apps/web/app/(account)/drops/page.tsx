import type { Metadata } from "next";
import { StockLabel } from "@/components/cups/StockLabel";
import { configuredDrops } from "@/lib/drops/config";
import { DROP_LANES, dropHosts, dropPath } from "@/lib/drops/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Drops | Ticker Tribes",
  description: "A host commits a release. It opens when two stockholder groups on Base both show up.",
};

export default function DropsPage() {
  let drops: ReturnType<typeof configuredDrops> = [];
  try {
    drops = configuredDrops();
  } catch (error) {
    console.error("[drops]", error instanceof Error ? error.message : "invalid configuration");
  }
  return (
    <div className="cup-wrap cup-list">
      <section className="cup-hero">
        <h1>Holder Drops</h1>
        <p>Two stock armies unlock a release together. Each army needs enough verified holders to check in.</p>
      </section>
      {drops.length ? (
        <ul className="cup-events">
          {drops.map(({ rules }) => (
            <li key={rules.id}>
              <a href={dropPath(rules.id)}>
                <span className="cup-kicker">{dropHosts(rules).map((host) => host.name).join(" × ")}</span>
                <strong>{rules.title}</strong>
                <span>{dropHosts(rules).map((host) => host.release.title).join(" + ")}</span>
                <span className="drop-targets">
                  {DROP_LANES.map((key) => {
                    const lane = rules.lanes[key];
                    return <span key={key}><StockLabel {...lane} />{lane.target} {lane.target === 1 ? "holder" : "holders"}</span>;
                  })}
                </span>
                <span className="cup-event-link">View Drop <span aria-hidden="true">→</span></span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="cup-panel">No Drops are open yet. <a href="/war">Open the Weekend War</a></p>}
      <ol className="cup-how" aria-label="How Drops work">
        <li><b>Check the targets</b>The host sets a target for each stock and picks the Base block used to check holdings.</li>
        <li><b>Sign a check-in</b>Pick one group. Sign a free message with the wallet that held the stock at that block.</li>
        <li><b>Open the release</b>Once both groups reach their targets, the host’s page checks the public proof and opens the release.</li>
      </ol>
    </div>
  );
}
