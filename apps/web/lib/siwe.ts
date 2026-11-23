import { SiweMessage } from "siwe";

const DOMAIN =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/^https?:\/\//, "") ||
  "localhost:3000";

export function createSiweMessage(address: string, nonce: string, uri: string): string {
  const message = new SiweMessage({
    domain: DOMAIN,
    address,
    statement: "Sign in to Ticker Tribes",
    uri,
    version: "1",
    chainId: 1,
    nonce,
  });
  return message.prepareMessage();
}

export async function verifySiweMessage(
  message: string,
  signature: string
): Promise<{ address: string; success: boolean }> {
  try {
    const siweMessage = new SiweMessage(message);
    const result = await siweMessage.verify({ signature });
    if (result.success) {
      return { address: siweMessage.address, success: true };
    }
    return { address: "", success: false };
  } catch {
    return { address: "", success: false };
  }
}
