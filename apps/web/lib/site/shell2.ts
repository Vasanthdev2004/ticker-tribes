/**
 * The page shell of the second design: head, nav, footer and the small page script, shared by the home page
 * (home2.ts) and the data pages (War Room, ranks, army, stats, soldier). Base's official palette, Geist, pill
 * buttons (public/v2.css). The data pages also load site.css for their tables, chart and feed, and
 * v2-pages.css, which gives those the new tokens and tiles.
 */
import { STOCK_TOKENS } from "@ticker-tribes/shared";

import { html, raw, type Raw } from "./html";
import type { ShellOptions } from "./shell";
import { miniAppEmbed } from "../miniapp";
import { THEME_BOOT, THEME_KEY, WALLET_KEY } from "./theme";

export const RING = raw('<svg class="v2-ring" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/></svg>');
export const ARROW = raw('<svg class="v2-arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h9M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>');

function head(o: ShellOptions, pages: boolean): Raw {
  const origin = (o.origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  // a link shared in a Farcaster cast shows this picture and a button that opens the page as a mini app
  const embed = { origin, url: o.path ?? "/", image: o.embedImage ?? "/og?embed=1", button: o.embedButton ?? "Choose an army" };
  return html`<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>${raw(THEME_BOOT)};${raw(MOTION_BOOT)}</script>
<title>${o.title}</title>
<meta name="description" content="${o.description}">
<meta property="og:type" content="website">
<meta property="og:title" content="${o.title}">
<meta property="og:description" content="${o.description}">
<meta property="og:image" content="${origin}${o.image ?? "/og"}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${o.title}">
<meta name="twitter:description" content="${o.description}">
<meta name="twitter:image" content="${origin}${o.image ?? "/og"}">
<meta name="fc:miniapp" content="${miniAppEmbed(embed)}">
<meta name="fc:frame" content="${miniAppEmbed(embed, true)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#ffffff">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="/v2.css">
${pages ? raw('<link rel="stylesheet" href="/site.css">\n<link rel="stylesheet" href="/v2-pages.css">') : ""}
${o.head ?? ""}
</head>`;
}

function nav(o: ShellOptions): Raw {
  const h = o.home;
  const cur = (k: string) => (o.current === k ? raw(' aria-current="page"') : "");
  return html`<header class="v2-nav">
  <div class="v2-wrap v2-nav__in">
    <a class="v2-brand" href="/">${RING}<span>Ticker Tribes</span></a>
    <nav class="v2-nav__links" aria-label="Main">
      <a href="${h}#armies">Armies</a><a href="/war"${cur("war")}>War</a><a href="/race">Race</a><a href="/drops">Drops</a><a href="/ranks"${cur("ranks")}>Ranks</a><a href="/stats"${cur("stats")}>Stats</a><a href="${h}#questions">Questions</a><a href="/me" data-me hidden>My army</a>
    </nav>
    <div class="v2-nav__end">
      <button class="v2-theme" type="button" data-theme-toggle aria-label="Switch between the light and dark theme">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="4" fill="currentColor"/><path d="M10 1.5v2.2M10 16.3v2.2M1.5 10h2.2M16.3 10h2.2M4 4l1.5 1.5M14.5 14.5 16 16M4 16l1.5-1.5M14.5 5.5 16 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>
      <a class="v2-btn v2-btn--primary v2-btn--sm" href="${h}#armies">Choose an army</a>
    </div>
  </div>
</header>`;
}

/** The footer: the join band and the giant wordmark on the home page; the link columns everywhere. */
export function footer2(o: { home: "" | "/"; full?: boolean }): Raw {
  const h = o.home;
  return html`<footer class="v2-footer">
  <div class="v2-wrap">
    ${
      o.full
        ? html`<div class="v2-cta">
      <h2>Join an army with $1 of stock.</h2>
      <a class="v2-btn v2-btn--primary" href="${h}#armies">Choose an army</a>
    </div>`
        : ""
    }
    <div class="v2-footer__cols">
      <div><h3>Armies</h3>${STOCK_TOKENS.slice(0, 5).map((t) => html`<a href="/army/${t.ticker}">${t.ticker} Army</a>`)}</div>
      <div><h3>More armies</h3>${STOCK_TOKENS.slice(5).map((t) => html`<a href="/army/${t.ticker}">${t.ticker} Army</a>`)}</div>
      <div><h3>Game</h3><a href="/war">War Room</a><a href="/race">Race the Weekend</a><a href="/drops">Drops</a><a href="/ranks">Ranks</a><a href="/stats">Stats</a><a href="${h}#questions">Questions</a></div>
      <div><h3>Open source</h3><a href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a><a href="/proof">Technical proof</a></div>
      <p class="v2-footer__legal">© 2026 Ticker Tribes. Not available to US persons. Not investment advice. Stock names, tickers and logos are trademarks of their owners.</p>
    </div>
  </div>
  ${o.full ? raw('<p class="v2-footer__word" aria-hidden="true">tribes</p>') : ""}
</footer>`;
}

/** The theme button, the countdowns (<b data-until="unix seconds">) and the copy buttons (<button data-copy>). */
const SCRIPT = `(()=>{const r=document.documentElement;
try{if(/^0x[0-9a-f]{40}$/.test(localStorage.getItem('${WALLET_KEY}')||''))document.querySelectorAll('[data-me]').forEach(e=>{e.hidden=false})}catch(x){}
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-theme-toggle]');if(t){const d=r.dataset.theme==='dark';r.dataset.theme=d?'light':'dark';try{localStorage.setItem('${THEME_KEY}',d?'light':'dark')}catch(x){}return}
const b=e.target.closest&&e.target.closest('[data-copy]');if(b&&navigator.clipboard)navigator.clipboard.writeText(b.dataset.copy).then(()=>{const s=b.textContent;b.textContent=b.dataset.copied||'Copied';setTimeout(()=>{b.textContent=s},2000)})});
const els=document.querySelectorAll('[data-until]');if(els.length){const p=n=>String(n).padStart(2,'0');const tick=()=>{const now=Date.now()/1000;els.forEach(el=>{const u=Number(el.dataset.until);if(!u)return;let s=Math.max(0,Math.floor(u-now));const d=Math.floor(s/86400);s%=86400;el.textContent=(d?d+'d ':'')+p(Math.floor(s/3600))+':'+p(Math.floor(s%3600/60))+':'+p(s%60)})};tick();setInterval(tick,1000)}})()`;

/**
 * Before paint: hide what the entrance will bring in, unless the visitor asked for reduced motion. If v2.js never
 * runs (blocked or failed), everything is shown after 3.5 seconds.
 */
/**
 * Inside a Farcaster client (an iframe or an app web view) load the Mini App SDK, tell the client the page is ready
 * (it shows its splash until then) and turn "Cast on Farcaster" links into the client's own composer.
 */
export const MINIAPP_BOOT = `if(window.self!==window.top||window.ReactNativeWebView){var m=document.createElement('script');m.src='/vendor/miniapp-sdk.min.js';m.onload=function(){var sdk=window.miniapp&&window.miniapp.sdk;if(!sdk)return;sdk.isInMiniApp().then(function(y){if(!y)return;document.documentElement.classList.add('in-miniapp');sdk.actions.ready();document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-cast]');if(!a)return;e.preventDefault();sdk.actions.composeCast({text:a.dataset.castText||'',embeds:[a.dataset.cast]})})})};document.head.appendChild(m)}`;

const MOTION_BOOT = `if(!matchMedia('(prefers-reduced-motion: reduce)').matches){var r=document.documentElement;r.classList.add('v2-pre');setTimeout(function(){if(!window.__v2)r.classList.add('v2-in','v2-safe')},3500)}`;

/** A whole page. `pages` loads the data pages' styles; the home page passes its own footer. */
export function shell2(o: ShellOptions, main: Raw, foot?: Raw, pages = true): Raw {
  return html`<html lang="en"${pages ? raw(' class="v2-pages"') : ""}>
${head(o, pages)}
<body>
<a class="v2-skip" href="#top">Skip to content</a>
${nav(o)}
${main}
${foot ?? footer2({ home: o.home })}
<script>${raw(SCRIPT)}</script>
<script>${raw(MINIAPP_BOOT)}</script>
<script src="/vendor/lenis.min.js" defer></script>
<script src="/v2.js" defer></script>
</body>
</html>`;
}
