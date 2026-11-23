/**
 * B20 balances are raw and never change for splits or dividends. Corporate actions update a
 * UI multiplier instead (18-decimal fixed point, WAD). Display value = raw * multiplier / WAD.
 * See docs.base.org/specifications/b20/concepts/multipliers.
 *
 * Store raw amounts. Convert only for display and dollar values.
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
 * @param raw          raw balance (token decimals)
 * @param decimals     token decimals
 * @param uiMultiplier current UI multiplier (WAD)
 * @param price        price per share from the feed
 * @param priceDecimals decimals of the price feed
 */
export function usdMicros(
  raw: bigint,
  decimals: number,
  uiMultiplier: bigint,
  price: bigint,
  priceDecimals: number,
): bigint {
  if (price <= 0n) return 0n;
  const shares = toUiAmount(raw, uiMultiplier); // still in token decimals
  return (shares * price * 10n ** 6n) / (10n ** BigInt(decimals) * 10n ** BigInt(priceDecimals));
}

/** Minimum holding, in 1e-6 dollars, to count as an active army member ($1). */
export const MIN_ACTIVE_USD_MICROS = 1_000_000n;

export function isActiveHolding(valueUsdMicros: bigint): boolean {
  return valueUsdMicros >= MIN_ACTIVE_USD_MICROS;
}
