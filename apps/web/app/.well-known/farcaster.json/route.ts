import { MINIAPP_NAME, MINIAPP_SPLASH_BG, appOrigin } from "@/lib/miniapp";

export const dynamic = "force-dynamic";

/**
 * The Mini App manifest (miniapps.farcaster.xyz/docs/guides/publishing). The account association proves the
 * domain belongs to a Farcaster account; it is made once in Farcaster's manifest tool for this exact domain and
 * given to the deployment as FARCASTER_ACCOUNT_ASSOCIATION (the tool's JSON with header, payload, signature).
 * It is public once served, but it is set in the host's settings, not in the repository.
 */
export function GET() {
  const origin = appOrigin();
  let accountAssociation: unknown;
  try {
    const raw = process.env.FARCASTER_ACCOUNT_ASSOCIATION;
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.header && parsed?.payload && parsed?.signature) accountAssociation = { header: parsed.header, payload: parsed.payload, signature: parsed.signature };
  } catch {
    // a malformed value is left out, so the manifest still serves
  }
  const miniapp = {
    version: "1",
    name: MINIAPP_NAME,
    homeUrl: origin,
    iconUrl: `${origin}/miniapp-icon.png`, // static: an RGB PNG without alpha (scripts/make-miniapp-icon.mjs)
    splashImageUrl: `${origin}/miniapp/splash`,
    splashBackgroundColor: MINIAPP_SPLASH_BG,
    subtitle: "Stock armies on Base",
    description: "Hold 1 dollar of a tokenized stock on Base, join its army, keep a hold streak and fight the Weekend War.",
    primaryCategory: "finance",
    tags: ["stocks", "base", "leaderboard", "community", "onchain"],
    heroImageUrl: `${origin}/og`,
    tagline: "Pick a stock. Join its army.",
    ogTitle: "Ticker Tribes",
    ogDescription: "Army leaderboards for tokenized stocks on Base.",
    ogImageUrl: `${origin}/og`,
    requiredChains: ["eip155:8453"],
  };
  return Response.json({ ...(accountAssociation ? { accountAssociation } : {}), miniapp, frame: miniapp }, { headers: { "cache-control": "public, max-age=0, s-maxage=300" } });
}
