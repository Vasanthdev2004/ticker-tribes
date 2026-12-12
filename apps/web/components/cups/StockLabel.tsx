import { stockLogo } from "@/lib/stock-logos";

/** Server-rendered stock identity for the Cup and Drop lists and their detail pages. */
export function StockLabel({ ticker, symbol }: { ticker: string; symbol: string }) {
  const { src } = stockLogo(ticker);
  return (
    <span className="cup-stock">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" width="24" height="24" />}
      {symbol}
    </span>
  );
}
