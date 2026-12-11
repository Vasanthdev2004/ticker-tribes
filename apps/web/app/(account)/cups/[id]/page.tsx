import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CupBoard } from "@/components/cups/CupBoard";
import { configuredCup } from "@/lib/cups/config";
import { CUP_ID, cupPath, isCupSide } from "@/lib/cups/rules";
import { miniAppEmbed } from "@/lib/miniapp";
import { stockLogo } from "@/lib/stock-logos";

export const dynamic = "force-dynamic";
type Props = { params: { id: string }; searchParams: { team?: string | string[] } };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const cup = CUP_ID.test(params.id) ? configuredCup(params.id) : undefined;
  if (!cup) return { title: "Cup not found | Ticker Tribes" };
  const side = isCupSide(searchParams.team) ? searchParams.team : undefined;
  const title = side ? "Back " + cup.teams[side] + " | " + cup.title : cup.title + " | Ticker Tribes";
  const description = cup.teams.blue + " vs. " + cup.teams.amber + ". One point per qualifying " + cup.symbol + " wallet at the closing block.";
  const path = cupPath(cup.id, side);
  const image = cupPath(cup.id) + "/card" + (side ? "?team=" + side : "");
  const embedImage = image + (side ? "&" : "?") + "embed=1";
  const embed = { origin: cup.origin, url: path, image: embedImage, button: side ? "Back this team" : "Open the Cup" };
  return {
    title, description,
    alternates: { canonical: cup.origin + cupPath(cup.id) },
    openGraph: { title, description, url: cup.origin + path, images: [{ url: cup.origin + image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [cup.origin + image] },
    other: { "fc:miniapp": miniAppEmbed(embed), "fc:frame": miniAppEmbed(embed, true) },
  };
}

export default function CupPage({ params, searchParams }: Props) {
  const cup = CUP_ID.test(params.id) ? configuredCup(params.id) : undefined;
  if (!cup) notFound();
  const invited = isCupSide(searchParams.team) ? searchParams.team : undefined;
  const logo = stockLogo(cup.ticker);
  return (
    <div className="cup-wrap">
      <div className="cup-topline"><a href="/cups">← All Cups</a><a href={"/army/" + cup.ticker}>{cup.ticker} army ↗</a></div>
      <section className="cup-hero">
        <p className="cup-kicker">
          <span className="cup-stock">
            {/* Company marks are small existing local SVGs and are decorative next to the ticker. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo.src && <img src={logo.src} alt="" width="18" height="18" />}
            {cup.symbol}
          </span>
          <span>Base Mainnet</span>
        </p>
        <h1>{cup.title}</h1>
        <p>{invited ? "You’ve been invited to back " + cup.teams[invited] + "." : "Two communities rally around the same stock."} Each wallet that qualifies at the closing block earns one point for its team.</p>
      </section>
      <CupBoard rules={cup} invited={invited} />
    </div>
  );
}
