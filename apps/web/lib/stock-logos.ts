/**
 * The companies' own marks for the armies, shown on a white tile. The files in public/assets/icons/stocks
 * come from the taste-skill icon resolver (icons.mjs): Gil Barbara's SVG Logos (CC0) where a colour mark exists,
 * else Simple Icons (CC0) in the brand colour; icons-credits.json there records each source. Stocks without
 * a bundled mark show their ticker in the brand colour.
 * The marks are trademarks of their owners, used to name the stock (the footer says so).
 *
 * Plain data, no server imports: the site pages (lib/site) and the React wallet pages both read it.
 */
export interface StockLogo {
  /** Path under /public, or null when no permitted mark exists. */
  src: string | null;
  /** The brand colour: the ticker's colour on a tile without a mark. */
  colour: string;
  /** A wordmark wider than tall (Nvidia, SpaceX): drawn smaller so it fits the square tile. */
  wide?: boolean;
}

const DIR = "/assets/icons/stocks";

export const STOCK_LOGOS: Record<string, StockLogo> = {
  NVDA: { src: `${DIR}/nvidia.svg`, colour: "#76B900", wide: true },
  META: { src: `${DIR}/meta-icon.svg`, colour: "#0081FB" },
  AAPL: { src: `${DIR}/apple.svg`, colour: "#000000" },
  GOOGL: { src: `${DIR}/google-icon.svg`, colour: "#4285F4" },
  AMZN: { src: null, colour: "#FF9900" },
  MSFT: { src: `${DIR}/microsoft-icon.svg`, colour: "#00A4EF" },
  MSTR: { src: `${DIR}/microstrategy.svg`, colour: "#D9232E" },
  SNDK: { src: null, colour: "#E01F26" },
  SPCX: { src: `${DIR}/spacex.svg`, colour: "#000000", wide: true },
  TSLA: { src: `${DIR}/tesla.svg`, colour: "#CC0000" },
  // Coinbase's stock icon URLs, recorded in public/tribes/stocks/sources.json.
  ANT: { src: "/tribes/stocks/ANT.png", colour: "#9F482B" },
  CRCL: { src: "/tribes/stocks/CRCL.png", colour: "#2365B7" },
  INTC: { src: "/tribes/stocks/INTC.png", colour: "#0068B5" },
};

export const stockLogo = (ticker: string): StockLogo => STOCK_LOGOS[ticker] ?? { src: null, colour: "#0052FF" };
