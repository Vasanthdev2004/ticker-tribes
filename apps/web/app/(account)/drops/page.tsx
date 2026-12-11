import type { Metadata } from "next";
import { configuredDrops } from "@/lib/drops/config";
import { dropHosts, dropPath } from "@/lib/drops/rules";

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
        <p className="cup-kicker">Ticker Tribes</p>
        <h1>Drops</h1>
        <p>A host commits a release. It opens only when two stockholder groups each bring their own number of verified holders.</p>
      </section>
      {drops.length ? (
        <ul className="cup-events">
          {drops.map(({ rules }) => (
            <li key={rules.id}>
              <a href={dropPath(rules.id)}>
                <span className="cup-kicker">{dropHosts(rules).map((host) => host.name).join(" × ")} commit{rules.coHost ? "" : "s"}</span>
                <strong>{dropHosts(rules).map((host) => host.release.title).join(" + ")}</strong>
                <span className="cup-versus">{rules.lanes.a.target} {rules.lanes.a.symbol} <i>and</i> {rules.lanes.b.target} {rules.lanes.b.symbol} holders</span>
                <span className="cup-kicker">{rules.title}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="cup-panel">No Drops are open yet. <a href="/war">Open the Weekend War</a></p>}
      <ol className="cup-how">
        <li><b>A host commits</b>One real release, two stocks, a number of holders for each group and a fixed Base block the holdings are read at.</li>
        <li><b>Holders join</b>Each signs one message for one group from the wallet that held the stock at that block. No transaction, no fee.</li>
        <li><b>Both show up</b>When both groups reach their target, the host&apos;s own page checks the public proof against Base and opens the release.</li>
      </ol>
    </div>
  );
}
