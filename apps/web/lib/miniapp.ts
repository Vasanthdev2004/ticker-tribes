/**
 * The Farcaster Mini App of Ticker Tribes: the same site, opened inside a Farcaster client (miniapps.farcaster.xyz).
 * The manifest is app/.well-known/farcaster.json/route.ts; every page carries the embed tag built here, so a link
 * shared in a cast shows a picture and a button that opens the app.
 */
export const MINIAPP_NAME = "Ticker Tribes";
export const MINIAPP_SPLASH_BG = "#0000ff"; // Base Blue

export const appOrigin = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** The embed JSON for <meta name="fc:miniapp"> (and fc:frame, the older name). The image must be 3:2. */
export function miniAppEmbed(o: { origin: string; url: string; image: string; button: string }, legacy = false): string {
  return JSON.stringify({
    version: "1",
    imageUrl: `${o.origin}${o.image}`,
    button: {
      title: o.button,
      action: {
        type: legacy ? "launch_frame" : "launch_miniapp",
        name: MINIAPP_NAME,
        url: `${o.origin}${o.url}`,
        splashImageUrl: `${o.origin}/miniapp/splash`,
        splashBackgroundColor: MINIAPP_SPLASH_BG,
      },
    },
  });
}
