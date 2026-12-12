import { THEME_BOOT, WALLET_KEY } from "@/lib/site/theme";

/**
 * /me ("My army" in the nav): the visitor's own soldier page. The site pages are plain HTML and know no wallet, so
 * the wallet pages remember the last connected address in this browser (components/RememberWallet.tsx) and this
 * page forwards to its soldier page; with none remembered it goes to the join page.
 */
export function GET() {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>My army: Ticker Tribes</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${THEME_BOOT}</script>
<style>html[data-theme="dark"]{color-scheme:dark;background:#0a0b0d}</style>
<script>(function(){var a=null;try{a=localStorage.getItem('${WALLET_KEY}')}catch(e){}location.replace(/^0x[0-9a-f]{40}$/.test(a||'')?'/soldier/'+a:'/account')})()</script>
<noscript><link rel="stylesheet" href="/v2.css"></noscript>
</head><body><noscript><main class="v2-wrap">
  <h1>My army</h1><p>Enable JavaScript to open your wallet’s Shareholder Card.</p>
  <p><a href="/account">Join an army</a> · <a href="/#armies">Browse armies</a></p>
</main></noscript></body></html>`;
  return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
