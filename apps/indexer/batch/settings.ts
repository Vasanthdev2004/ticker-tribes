import { getAddress, isAddress, zeroAddress } from "viem";

function positive(name: string, value: string | undefined) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error("Invalid " + name);
  return number;
}

export function settings(env: NodeJS.ProcessEnv) {
  const { DATABASE_SCHEMA: source, DATABASE_URL, REGISTRY_ADDRESS, RPC_URL } = env;
  if (!source || !/^[a-z][a-z0-9_]{0,44}$/.test(source)) throw new Error("Invalid DATABASE_SCHEMA");
  if (!DATABASE_URL || !RPC_URL) throw new Error("DATABASE_URL and RPC_URL must be set");
  if (!REGISTRY_ADDRESS || !isAddress(REGISTRY_ADDRESS) || getAddress(REGISTRY_ADDRESS) === zeroAddress) {
    throw new Error("Invalid REGISTRY_ADDRESS");
  }
  const rpc = new URL(RPC_URL);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(rpc.hostname);
  if (!local && rpc.protocol !== "https:") throw new Error("Use HTTPS for remote RPCs");
  return {
    source,
    schema: source + "_batch_v1",
    databaseUrl: DATABASE_URL,
    rpc: RPC_URL,
    registry: getAddress(REGISTRY_ADDRESS),
    start: positive("REGISTRY_START_BLOCK", env.REGISTRY_START_BLOCK),
    interval: positive("CLOCK_INTERVAL_BLOCKS", env.CLOCK_INTERVAL_BLOCKS ?? "3000"),
    port: positive("PORT", env.PORT ?? "42069"),
    // Anvil does not publish L1 safe heads. Never use the unconfirmed tip on Base.
    tag: local ? "latest" as const : "safe" as const,
    pollMs: local ? 400 : 20_000,
  };
}
export type Settings = ReturnType<typeof settings>;
