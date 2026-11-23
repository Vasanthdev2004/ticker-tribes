/**
 * B20 balances are raw and never change for splits or dividends. Corporate actions update a
 * UI multiplier instead (18-decimal fixed point, WAD). Display value = raw * multiplier / WAD.
 * See docs.base.org/specifications/b20/concepts/multipliers.
 *
 * Store raw amounts. Use the multiplier only to display shares; dollar values use raw x feed price (below).
 */

export const WAD = 10n ** 18n;

/** Raw token amount to the shares a wallet shows, using the current UI multiplier. */
export function toUiAmount(raw: bigint, uiMultiplier: bigint): bigint {
  return (raw * uiMultiplier) / WAD;
}

/** Shares as shown in a wallet back to the raw amount, rounded down. */
export function fromUiAmount(ui: bigint, uiMultiplier: bigint): bigint {
  if (uiMultiplier === 0n) throw new Error("uiMultiplier is zero");
  return (ui * WAD) / uiMultiplier;
}

/**
 * Dollar value of a raw balance, in 1e-6 dollars (USDC units).
 *
 * The Coinbase Chainlink feeds price ONE RAW TOKEN, so the UI multiplier is not applied here: a split or dividend
 * changes the multiplier (and the shares a wallet shows), never the raw balance or the feed's unit. Checked on
 * Base on 2026-11-23 with SNDK after its 8-for-1 split: the feed read $663.76 while one wallet share traded at
 * $83.03, and a simulated $5 buy returned raw tokens worth $5.00 at raw x feed (`pnpm --filter kill-checks buy`).
 * The price of one wallet share is feed price / multiplier (see `sharePrice`).
 *
 * @param raw          raw balance (token decimals)
 * @param decimals     token decimals
 * @param price        feed price of one raw token
 * @param priceDecimals decimals of the price feed
 */
export function usdMicros(raw: bigint, decimals: number, price: bigint, priceDecimals: number): bigint {
  if (price <= 0n) return 0n;
  return (raw * price * 10n ** 6n) / (10n ** BigInt(decimals) * 10n ** BigInt(priceDecimals));
}

/** Price of one share as a wallet shows it, in the feed's decimals: feed price / UI multiplier. */
export function sharePrice(price: bigint, uiMultiplier: bigint): bigint {
  if (uiMultiplier === 0n) throw new Error("uiMultiplier is zero");
  return (price * WAD) / uiMultiplier;
}

/** Minimum holding, in 1e-6 dollars, to count as an active army member ($1). */
export const MIN_ACTIVE_USD_MICROS = 1_000_000n;

export function isActiveHolding(valueUsdMicros: bigint): boolean {
  return valueUsdMicros >= MIN_ACTIVE_USD_MICROS;
}
