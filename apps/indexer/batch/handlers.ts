// Loaded by the same registration calls as the original indexer. Only these
// fields are consumed by the domain handlers. The Anvil test exercises both runtimes.
import type { Hex, ReadContractParameters } from "viem";
import type { eventStore } from "./store";

type HandlerInput = {
  event: {
    block: { timestamp: bigint; number: bigint };
    transaction?: { hash: Hex };
    log?: { logIndex: number };
    args?: unknown;
  };
  context: {
    db: ReturnType<typeof eventStore>;
    client: { readContract: (args: ReadContractParameters) => Promise<unknown> };
  };
};

type Handler = (input: HandlerInput) => Promise<void>;
const handlers = new Map<string, Handler>();

export const ponder = {
  on(name: string, handler: Handler) {
    if (handlers.has(name)) throw new Error("Duplicate event handler: " + name);
    handlers.set(name, handler);
  },
};
export function handler(name: string) {
  const fn = handlers.get(name);
  if (!fn) throw new Error("No handler for " + name);
  return fn;
}
