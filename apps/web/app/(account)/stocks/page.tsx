import type { Metadata } from "next";
import { appOrigin, miniAppEmbed } from "@/lib/miniapp";
import { getDirectory } from "@/lib/stocks/catalog";
import { asOrder, asView } from "@/lib/stocks/directory";
import { StockDirectory } from "./StockDirectory";
import "./stocks.css";

const title = "Explore stocks | Ticker Tribes";
const description = "Find a Coinbase tokenized stock on Base, join its army or vote for the next army to launch.";
const embed = { origin: appOrigin(), url: "/stocks", image: "/og?embed=1", button: "Explore stocks" };
export const metadata: Metadata = {
  title, description, openGraph: { title, description, images: ["/og"] },
  other: { "fc:miniapp": miniAppEmbed(embed), "fc:frame": miniAppEmbed(embed, true) },
};

type Query = Record<string, string | string[] | undefined>;
export default async function StocksPage({ searchParams }: { searchParams: Query }) {
  const directory = await getDirectory();
  return <StockDirectory {...directory}
    initialQuery={typeof searchParams.q === "string" ? searchParams.q.slice(0, 100) : ""}
    initialView={asView(searchParams.view)} initialOrder={asOrder(searchParams.sort)} />;
}
