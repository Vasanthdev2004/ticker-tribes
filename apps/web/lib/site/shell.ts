/** The shared page shell: head, nav, footer and the kit's scripts (markup follows public/assets starter). */
import { FOUNDING_STOCKS } from "@ticker-tribes/shared";

import { html, raw, type Raw } from "./html";
import { THEME_BOOT, THEME_COLOR, THEME_KEY } from "./theme";

export const MAIN_ACTION = "Choose an army";

const ARROW = raw(
  '<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>',
);
export const arrow = () => ARROW;

const logo = (href: string) =>
  html`<a class="nav__logo" href="${href}"><span class="mark" data-mark="ring" aria-hidden="true"></span>Ticker Tribes</a>`;

const THEME_BUTTON = raw(
  `<button class="tt-theme" type="button" data-theme-toggle aria-label="Switch to the light theme">
        <svg class="tt-theme__sun" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.4"/><path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4"/></svg>
        <svg class="tt-theme__moon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16.2 12.1A6.8 6.8 0 0 1 7.9 3.8a6.8 6.8 0 1 0 8.3 8.3z"/></svg>
        <span class="tt-theme__label">Light theme</span>
      </button>`,
);

export interface ShellOptions {
  title: string;
  description: string;
  /** "" on the home page (links are #ids there), "/" elsewhere. */
  home: "" | "/";
  /** Which nav word is the current page, on inner pages. */
  current?: "war" | "ranks" | "stats";
  /** Extra head markup (moment preloads on the home page). */
  head?: Raw;
  /** Share image path (default the home hero) and the site origin, so og:image is an absolute URL. */
  image?: string;
  origin?: string;
  /** This page's path with its query, the 3:2 picture and the button text of its Farcaster embed (shell2.ts). */
  path?: string;
  embedImage?: string;
  embedButton?: string;
  /** Kit moments are only mounted on the home page. */
  moments?: boolean;
}

function head(o: ShellOptions): Raw {
  return html`<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>${raw(THEME_BOOT)}</script>
<title>${o.title}</title>
<meta name="description" content="${o.description}">
<meta property="og:type" content="website">
<meta property="og:title" content="${o.title}">
<meta property="og:description" content="${o.description}">
<meta property="og:image" content="${(o.origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}${o.image ?? "/share.jpg"}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#0a0b0d">
<meta name="site-kind" content="software">
<meta name="page-type" content="software">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Reddit+Sans:wght@400..700&family=JetBrains+Mono:wght@400..500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/system.css">
<link rel="stylesheet" href="/assets/ui/cards.css">
<link rel="stylesheet" href="/assets/motion/motion.css">
<link rel="stylesheet" href="/assets/backgrounds/backgrounds.css">
<link rel="stylesheet" href="/assets/layout/layout.css">
<link rel="stylesheet" href="/assets/icons/icon.css">
<style>
:root {
  --p-bg: #0a0b0d; --p-surface: #14161b; --p-ink: #f4f6fa; --p-muted: #9aa1ad;
  --p-accent: #0052ff; --p-accent-ink: #ffffff; --p-action: #0052ff; --p-action-ink: #ffffff;
  --p-inv-bg: #f4f6fa; --p-inv-surface: #e1e3e7; --p-inv-ink: #0a0b0d; --p-inv-muted: #57595c;
  --p-inv-accent: #0052ff; --p-inv-accent-ink: #ffffff; --p-inv-action: #0052ff; --p-inv-action-ink: #ffffff;
  --font-display: "Reddit Sans", system-ui, sans-serif;
  --font-text: "Reddit Sans", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 500;
  --display-tracking: -0.03em;
  --display-tracking-xl: -0.04em;
  --ly-scale: 0.98;
  color-scheme: dark;
}
/* the light theme: the same Base blue on a cool white page; the footer turns dark */
:root[data-theme="light"] {
  --p-bg: #f4f6fa; --p-surface: #e6e9f0; --p-ink: #0a0b0d; --p-muted: #555b66;
  --p-inv-bg: #0a0b0d; --p-inv-surface: #14161b; --p-inv-ink: #f4f6fa; --p-inv-muted: #9aa1ad;
  color-scheme: light;
}
</style>
<link rel="stylesheet" href="/assets/ui/base.css">
<link rel="stylesheet" href="/assets/ui/window/fragment.css">
<link rel="stylesheet" href="/site.css">
<script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
<script src="/assets/backgrounds/backgrounds.js"></script>
<script>try{var r=new URLSearchParams(location.search).get('ref');if(r&&/^0x[0-9a-fA-F]{40}$/.test(r)&&!localStorage.getItem('tickertribes:ref'))localStorage.setItem('tickertribes:ref',r)}catch(e){}</script>
${o.head ?? ""}
</head>`;
}

function nav(o: ShellOptions): Raw {
  const h = o.home;
  const cur = (k: ShellOptions["current"]) => (o.current === k ? raw(' aria-current="page"') : "");
  return html`<header class="nav nav--centre">
  <div class="wrap nav__bar">
    <a class="skip-link" href="#top">Skip to content</a>
    ${logo(h ? "/" : "#top")}
    <nav class="nav__links" aria-label="Main">
      <div class="nav__item"><a class="nav__link" href="${h}#armies">Armies</a></div>
      <div class="nav__item"><a class="nav__link" href="/war"${cur("war")}>War</a></div>
      <div class="nav__item"><a class="nav__link" href="/ranks"${cur("ranks")}>Ranks</a></div>
      <div class="nav__item"><a class="nav__link" href="/stats"${cur("stats")}>Stats</a></div>
      <div class="nav__item"><a class="nav__link" href="${h}#questions">Questions</a></div>
    </nav>
    <div class="nav__actions">
      ${THEME_BUTTON}
      <a class="btn btn--primary" href="${h}#armies">${MAIN_ACTION}</a>
    </div>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
    </button>
  </div>
</header>`;
}

/** The close (row 1, close-word) and the dark footer (row 2), one last screen. */
export function footer(o: ShellOptions, close: { h2: string; line: string }): Raw {
  const h = o.home;
  return html`<footer class="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
  <div class="wrap">
    <div class="closing__cta close--word">
      <div class="section-head--split">
        <div><h2 id="close-h">${close.h2}</h2><p class="t-lead">${close.line}</p></div>
        <a class="btn btn--primary" href="${h}#armies">${MAIN_ACTION}${ARROW}</a>
      </div>
      <p class="close__word" aria-hidden="true">Ticker Tribes</p>
    </div>
    <div class="closing__links">
      <div class="grid">
        <div class="span-4 stack-4">
          ${logo(h ? "/" : "#top")}
          <p class="footer__lede">Army leaderboards for Coinbase tokenized stocks on Base. The stock stays in your own wallet.</p>
        </div>
        <div class="span-2 footer__col"><h3>Armies</h3><ul>${FOUNDING_STOCKS.slice(0, 5).map((t) => html`<li><a href="/army/${t.ticker}">${t.ticker} Army</a></li>`)}</ul></div>
        <div class="span-2 footer__col"><h3>More armies</h3><ul>${FOUNDING_STOCKS.slice(5).map((t) => html`<li><a href="/army/${t.ticker}">${t.ticker} Army</a></li>`)}</ul></div>
        <div class="span-2 footer__col"><h3>Game</h3><ul><li><a href="${h}#how">How it works</a></li><li><a href="/war">War Room</a></li><li><a href="/ranks">Ranks</a></li><li><a href="/stats">Stats</a></li><li><a href="${h}#questions">Questions</a></li></ul></div>
        <div class="span-2 footer__col"><h3>Open source</h3><ul><li><a href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a></li><li><a href="https://github.com/Vasanthdev2004/ticker-tribes/blob/main/docs/WEEKEND_WAR.md">War rules in full</a></li></ul></div>
      </div>
      <div class="footer__legal">
        <span>&copy; 2026 Ticker Tribes &nbsp; Not available to US persons. Not investment advice.</span>
        <div class="socials"></div>
        <span>Stock names, tickers and logos are trademarks of their owners.</span>
      </div>
    </div>
  </div>
</footer>`;
}

export function shell(o: ShellOptions, main: Raw, foot: Raw): Raw {
  return html`<html lang="en" data-type="software" data-radius="soft" data-buttons="solid" data-motion>
${head(o)}
<body>
<!-- type: software
     deal (round 2, 2026-11-23): hero centred, nav nav-centre, close close-word, footer footer-dark, rhythm surface-pairs,
     buttons solid, mark ring; palette: the client's own (dark page, Base blue #0052ff, start.mjs brand), type reddit,
     radius soft; effect: gradient-mesh (hero frame); moments: letters-assemble (#soldier), line-carries-colour (#ranks) -->
${nav(o)}
${main}
${foot}
<script type="module" src="/assets/system.js"></script>
<script type="module" src="/assets/motion/motion.js"></script>
<script type="module" src="/assets/layout/layout.js"></script>
<script>
/* live countdowns (the war page): <span data-until="unix seconds"> shows the time left, once a second */
(function(){var els=document.querySelectorAll('[data-until]');if(!els.length)return;function p(n){return String(n).padStart(2,'0')}
function tick(){var now=Date.now()/1000;els.forEach(function(el){var s=Math.max(0,Math.floor(+el.dataset.until-now));var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);el.textContent=(d?d+'d ':'')+p(h)+':'+p(m)+':'+p(s%60)})}
tick();setInterval(tick,1000)})();
/* theme button: flips dark and light, remembers the choice, and keeps the browser bar's colour in step */
(function(){var root=document.documentElement,meta=document.querySelector('meta[name="theme-color"]');
function show(){var light=root.dataset.theme==='light';if(meta)meta.content=light?'${THEME_COLOR.light}':'${THEME_COLOR.dark}';
document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.setAttribute('aria-label','Switch to the '+(light?'dark':'light')+' theme');var l=b.querySelector('.tt-theme__label');if(l)l.textContent=light?'Dark theme':'Light theme'})}
show();document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-theme-toggle]');if(!b)return;var light=root.dataset.theme!=='light';
root.classList.add('tt-theming');if(light)root.dataset.theme='light';else delete root.dataset.theme;try{localStorage.setItem('${THEME_KEY}',light?'light':'dark')}catch(x){}
show();setTimeout(function(){root.classList.remove('tt-theming')},320)})})();
/* copy buttons: <button data-copy="text"> copies it and says so for two seconds */
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-copy]');if(!b||!navigator.clipboard)return;navigator.clipboard.writeText(b.dataset.copy).then(function(){var t=b.textContent;b.textContent=b.dataset.copied||'Copied';setTimeout(function(){b.textContent=t},2000)})});
</script>
</body>
</html>`;
}
