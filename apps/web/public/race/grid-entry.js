import { HZ } from "./engine.js";

// Start the ticket during the countdown. Never delay local driving for the network.
// Keep the log only for this run, including retries after a lost finish response.
export function recordGrid(request, options) {
  const start = () => request({ ...options, action: "gridStart" });
  const ticket = start().catch(async (error) => {
    // A restart in the first second can hit the start limit. Retry during countdown.
    if (error.status !== 429) return null;
    await new Promise((resolve) => setTimeout(resolve, 1100));
    return start().catch(() => null);
  });
  let inputs = "";
  let pending;
  const limit = 300 * HZ;

  async function submit() {
    if (inputs.length > limit) return { message: "Over five minutes · Local only" };
    const entry = await ticket;
    if (!entry?.code) return { message: "No server entry · Local only" };
    try {
      const result = await request({ action: "gridFinish", code: entry.code, inputs });
      return { result };
    } catch (error) {
      if (error.status === 410) return { message: "Entry expired · Local only" };
      if (error.status === 400 || error.status === 409) return { message: "Unverified · Local only" };
      return { message: "Couldn’t confirm rank", retry: true };
    }
  }

  return {
    input(bits) {
      if (inputs.length <= limit) inputs += bits.toString(16);
    },
    finish() {
      if (!pending) pending = submit();
      return pending;
    },
    retry() {
      pending = submit();
      return pending;
    },
  };
}
