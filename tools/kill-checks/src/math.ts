const WAD = 10n ** 18n;

/**
 * Raw token amount worth `usdMicros` (1e-6 dollars), rounded up.
 * shares = usd / price; raw = shares / multiplier.
 */
export function rawForUsd(
  usdMicros: bigint,
  decimals: number,
  uiMultiplier: bigint,
  price: bigint,
  priceDecimals: number,
): bigint | undefined {
  if (price <= 0n || uiMultiplier <= 0n) return undefined;
  const num = usdMicros * 10n ** BigInt(decimals) * 10n ** BigInt(priceDecimals) * WAD;
  const den = 10n ** 6n * price * uiMultiplier;
  return (num + den - 1n) / den;
}

/** Cost of a buy versus the feed price, in percent (positive = paid more than the feed). */
export function costPercent(usdMicrosPaid: bigint, rawReceived: bigint, fairRawForPaid: bigint): number {
  if (rawReceived <= 0n || usdMicrosPaid <= 0n) return Number.NaN;
  return (Number(fairRawForPaid) / Number(rawReceived) - 1) * 100;
}
