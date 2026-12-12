/**
 * Coinbase tokenized stocks on Base (B20 standard).
 *
 * Founding token addresses were read from the Basescan links on https://www.base.org/stocks and feed addresses from
 * docs.base.org (list-tokenized-stocks), both on 2026-11-23.
 * VERIFY each one on Basescan before mainnet use (plan, kill check 2). Never take addresses
 * from search results or third-party lists.
 *
 * B20 tokens are native precompiles, so there is no bytecode and no verified contract page.
 */

export const BASE_CHAIN_ID = 8453;

export type Ticker =
  | "NVDA"
  | "META"
  | "AAPL"
  | "GOOGL"
  | "AMZN"
  | "MSFT"
  | "MSTR"
  | "SNDK"
  | "SPCX"
  | "TSLA"
  | "ANT"
  | "CRCL"
  | "INTC";

export interface StockToken {
  ticker: Ticker;
  /** Onchain symbol, e.g. NVDAc. */
  symbol: string;
  /** Lowercase address of the B20 precompile. */
  address: `0x${string}`;
  /**
   * Chainlink price feed proxy on Base (docs.base.org, list-tokenized-stocks, "Onchain"). 8 decimals, total-return,
   * frozen during corporate actions. Read with latestRoundData().
   */
  chainlinkFeed: `0x${string}`;
}

/** Founding armies in original deployment order. */
export const FOUNDING_STOCKS: readonly StockToken[] = [
  {
    ticker: "NVDA",
    symbol: "NVDAc",
    address: "0xb20000000000000000000078ee7ce2fe4908108c",
    chainlinkFeed: "0x04689a41629776563e6822f76f2e57d148d28513",
  },
  {
    ticker: "META",
    symbol: "METAc",
    address: "0xb2000000000000000000008bc8786b856e61707c",
    chainlinkFeed: "0x6526ae6797a76123638b863aee4dd27ba4e4b27d",
  },
  {
    ticker: "AAPL",
    symbol: "AAPLc",
    address: "0xb200000000000000000000c2e324d24d7eecd1fb",
    chainlinkFeed: "0x787f13dea48db0897cbcdd985de77809d837f988",
  },
  {
    ticker: "GOOGL",
    symbol: "GOOGLc",
    address: "0xb2000000000000000000002d0ba3164cc74f58b7",
    chainlinkFeed: "0x5bf49e0ffa937ce2fff033c739ad7c634c4d34f2",
  },
  {
    ticker: "AMZN",
    symbol: "AMZNc",
    address: "0xb200000000000000000000d9192b6b456483c2e8",
    chainlinkFeed: "0x06a8e4b3abb3b7543d8396fb2b763d22820cb295",
  },
  {
    ticker: "MSFT",
    symbol: "MSFTc",
    address: "0xb200000000000000000000ab99cfa739e253872b",
    chainlinkFeed: "0xeb10a6c9aa7e537aed766c08c35dae35b321b18c",
  },
  {
    ticker: "MSTR",
    symbol: "MSTRc",
    address: "0xb2000000000000000000004884b426556b92883d",
    chainlinkFeed: "0xb3ce282cd188b35da0e38d8bc7d58e33173d202a",
  },
  {
    ticker: "SNDK",
    symbol: "SNDKc",
    address: "0xb200000000000000000000397293cb8cda9a10c5",
    chainlinkFeed: "0x388b0dc46c0fb05a74bee0994fa5b02c6fcca2ea",
  },
  {
    ticker: "SPCX",
    symbol: "SPCXc",
    address: "0xb2000000000000000000007b9fcbd005511acbd5",
    chainlinkFeed: "0x6a634b235903c4ad6376892180d6ff8612e3fa68",
  },
  {
    ticker: "TSLA",
    symbol: "TSLAc",
    address: "0xb2000000000000000000001e800a7f5189430cd0",
    chainlinkFeed: "0xfaf869185383a24f8cb00e27bda6b63b9905dcb4",
  },
] as const;

/**
 * Matched by address against Coinbase's /v1/tokenized-stocks and /nav-feeds on 2026-12-12.
 * Configured candidates only. The live registry assigns IDs when the owner adds them.
 */
export const EXPANSION_STOCKS: readonly StockToken[] = [
  {
    ticker: "ANT",
    symbol: "ANTc",
    address: "0xb20000000000000000000016e38fd364d271ba28",
    chainlinkFeed: "0xeedc7412e991a3f2bd693eb2ac7fb0f27d4660da",
  },
  {
    ticker: "CRCL",
    symbol: "CRCLc",
    address: "0xb20000000000000000000019f6e7c675b73c2e4d",
    chainlinkFeed: "0x0231cf2635d1e17bb5c2462cc7504ba1fbd61f33",
  },
  {
    ticker: "INTC",
    symbol: "INTCc",
    address: "0xb2000000000000000000004aff16039ba04bdfbc",
    chainlinkFeed: "0xab657c39bac0d5886250d70849e2e3e008f2eecb",
  },
];

/** Supported stocks, including candidates. Use tribeOfToken or the indexer for registration and IDs. */
export const STOCK_TOKENS: readonly StockToken[] = [...FOUNDING_STOCKS, ...EXPANSION_STOCKS];

/** B20 policy registry precompile (docs.base.org, B20 constants). */
export const B20_POLICY_REGISTRY = "0x8453000000000000000000000000000000000002" as const;

/** Price feed decimals for every Coinbase stock feed. */
export const CHAINLINK_FEED_DECIMALS = 8;

export const TOKENIZED_STOCK_REGISTRY = "0x3f3e8cf41cdd3b1d118c16471ab0113dfddd5cad" as const;

const byAddress = new Map(STOCK_TOKENS.map((t) => [t.address, t]));
const byTicker = new Map(STOCK_TOKENS.map((t) => [t.ticker, t]));

export function tokenByAddress(address: string): StockToken | undefined {
  return byAddress.get(address.toLowerCase() as `0x${string}`);
}

export function tokenByTicker(ticker: string): StockToken | undefined {
  return byTicker.get(ticker.toUpperCase() as Ticker);
}
