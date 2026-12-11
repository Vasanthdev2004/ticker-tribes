import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DropBoard } from "@/components/drops/DropBoard";
import { configuredDrop } from "@/lib/drops/config";
import { DROP_ID, DROP_LANES, dropPath, isDropLane } from "@/lib/drops/rules";
import { miniAppEmbed } from "@/lib/miniapp";
import { stockLogo } from "@/lib/stock-logos";

export const dynamic = "force-dynamic";
type Props = { params: { id: string }; searchParams: { group?: string | string[] } };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const drop = DROP_ID.test(params.id) ? configuredDrop(params.id)?.rules : undefined;
  if (!drop) return { title: "Drop not found | Ticker Tribes" };
  const lane = isDropLane(searchParams.group) ? searchParams.group : undefined;
  const title = (lane ? "Join " + drop.lanes[lane].name + " | " : "") + drop.title + " | Ticker Tribes";
  const description = drop.host.name + " releases “" + drop.release.title + "” when " + drop.lanes.a.target + " " + drop.lanes.a.symbol + " holders and " + drop.lanes.b.target + " " + drop.lanes.b.symbol + " holders both show up.";
  const path = dropPath(drop.id, lane);
  const embed = { origin: drop.origin, url: path, image: "/og?embed=1", button: lane ? "Join this group" : "Open the Drop" };
  return {
    title, description,
    alternates: { canonical: drop.origin + dropPath(drop.id) },
    openGraph: { title, description, url: drop.origin + path, images: [{ url: drop.origin + "/og", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [drop.origin + "/og"] },
    other: { "fc:miniapp": miniAppEmbed(embed), "fc:frame": miniAppEmbed(embed, true) },
  };
}

export default function DropPage({ params, searchParams }: Props) {
  const drop = DROP_ID.test(params.id) ? configuredDrop(params.id)?.rules : undefined;
  if (!drop) notFound();
  const invited = isDropLane(searchParams.group) ? searchParams.group : undefined;
  return (
    <div className="cup-wrap">
      <div className="cup-topline"><a href="/drops">← All Drops</a><a href={drop.host.url} target="_blank" rel="noreferrer">{drop.host.name} ↗</a></div>
      <section className="cup-hero">
        <p className="cup-kicker">
          {DROP_LANES.map((key) => {
            const logo = stockLogo(drop.lanes[key].ticker);
            return (
              <span className="cup-stock" key={key}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo.src && <img src={logo.src} alt="" width="22" height="22" />}
                {drop.lanes[key].symbol}
              </span>
            );
          })}
          <span>on Base</span>
        </p>
        <h1>{drop.title}</h1>
        <p>{invited ? "You’ve been invited to join " + drop.lanes[invited].name + ". " : ""}{drop.host.name} releases “{drop.release.title}” when {drop.lanes.a.target} {drop.lanes.a.symbol} holders and {drop.lanes.b.target} {drop.lanes.b.symbol} holders both show up.</p>
      </section>
      <DropBoard rules={drop} invited={invited} />
    </div>
  );
}
