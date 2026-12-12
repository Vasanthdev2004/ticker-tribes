import { miniAppEmbed } from "../../lib/miniapp";
import { html, page, raw } from "../../lib/site/html";
import { MINIAPP_BOOT } from "../../lib/site/shell2";

// The garage owns the full viewport and all key events. Keep the site's mini app
// handoff, but leave out the scrolling shell, live indexer and wallet scripts.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const url = new URL(req.url);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? url.origin).replace(/\/$/, "");
  const title = "Race the Weekend 3D · Ticker Tribes";
  const description = "Drive three circuits shaped by the NVDA, TSLA and SNDK army scores from the December 4–6 Weekend War. Find a public race, invite friends or set a global time. No wallet needed.";
  const embed = { origin, url: "/race", image: "/race/cover.jpg", button: "Race the Weekend" };
  return page(html`<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#050a10">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${origin}/race/cover.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="fc:miniapp" content="${miniAppEmbed(embed)}">
  <meta name="fc:frame" content="${miniAppEmbed(embed, true)}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/race/game.css">
  <script type="module" src="/race/game.js"></script>
</head>
<body>
<noscript>Enable JavaScript to race or <a href="/">return to Ticker Tribes</a>.</noscript>
<main>
  <div id="game" tabindex="-1" role="region" aria-label="Race the Weekend arcade racer">
    <canvas id="screen" aria-label="Race course"></canvas>
    <canvas id="effects"></canvas>
    <section id="home" class="layer">
      <div class="micro" id="event"><i></i>BASE / STOCKS MAXXING</div>
      <div id="top" class="row">
        <a class="brand" href="/" aria-label="Back to Ticker Tribes">
          <svg viewBox="0 0 38 24" fill="currentColor">
            <path
              d="M6 1h9l-2 7h-9zm16 0h9l-2 7h-9zM12 8h9l-2 7h-9zm16 0h9l-2 7h-9zM2 15h9l-2 7H0zm16 0h9l-2 7h-9z"
            /></svg
          >Ticker Tribes
        </a>
        <div class="row">
          <button id="ghostBtn" hidden class="micro">Ghosts</button
          ><button class="icon" id="fullscreen" hidden aria-label="Enter fullscreen"></button
          ><button class="icon" id="help" aria-label="How to play"></button
          ><button class="icon" id="sound" aria-label="Toggle audio"></button>
        </div>
      </div>
      <svg id="wordmark" viewBox="0 0 420 146" aria-label="Race the Weekend" role="img"></svg>
      <nav id="net" aria-label="Online racing">
        <button id="multiplayer"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 6 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m3 3q3 1 3 6"/></svg>Multiplayer</button>
        <button id="leaderboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3v1q0 5 5 5m9-6h4v1q0 5-5 5m-4 2v6m-4 0h8"/></svg>Leaderboard</button>
      </nav>
      <div id="garage" aria-label="Paint"></div>
      <div id="grid">
        <div id="route">
          <div class="row">
            <span id="ticker" class="micro"></span
            ><svg id="spark" viewBox="0 0 153 35" aria-label="Weekend score chart"></svg
            ><span id="stat" class="micro"></span>
          </div>
          <div class="row">
            <button class="arr" id="prev" aria-label="Previous track"></button>
            <div id="location" class="roadName"></div>
            <button class="arr" id="next" aria-label="Next track"></button>
          </div>
        </div>
        <input id="rivalFile" type="file" accept=".json,application/json" hidden />
        <div id="goarea">
          <button id="mode" class="micro" aria-label="Switch race or time trial"></button
          ><button id="start" class="primary">
            Start race<svg viewBox="0 0 36 22" fill="currentColor">
              <path d="M0 1h8l8 10-8 10H0l8-10zm12 0h8l8 10-8 10h-8l8-10zm12 0h4l8 10-8 10h-4l8-10z" />
            </svg>
          </button>
        </div>
      </div>
    </section>
    <section id="hud" class="layer" hidden>
      <div id="liveGap" class="micro" hidden></div>
      <div id="trade">
        <div class="row mono"><b id="asset"></b><b id="points"></b></div>
        <svg viewBox="0 0 153 35" id="minichart"></svg>
        <div id="barTime" class="mono"></div>
      </div>
      <div id="chain" class="micro"></div>
      <button class="icon" id="camera" aria-label="Change camera" title="Camera (C)"></button>
      <div id="hudTop">
        <div>
          <div class="micro" id="tag">Position</div>
          <div class="figure" id="place"></div>
        </div>
        <div id="progress"><span></span></div>
        <div id="timing">
          <div class="micro">Time</div>
          <div id="time" class="mono">0:00.00</div>
        </div>
        <button id="pause" class="icon" aria-label="Pause"></button>
      </div>
      <div id="callout"></div>
      <div id="notice" class="caps"></div>
      <div id="energy">
        <div class="micro" id="boostLabel">Boost</div>
        <div class="meter"><div id="fuel"></div></div>
      </div>
      <div id="digits">
        <div id="speed" class="figure">0</div>
        <div class="micro" id="gear">KM/H</div>
      </div>
      <div id="hint" class="micro">← → Steer &nbsp; ↓ Brake &nbsp; Space Boost</div>
      <div class="row" id="touch">
        <div class="pad">
          <button id="left" aria-label="Left"></button><button id="right" aria-label="Right"></button>
        </div>
        <div class="pad"><button id="brake">Brake</button><button id="nitro">Boost</button></div>
      </div>
    </section>
    <section id="overlay" class="layer" hidden>
      <div class="sheet" id="sheet" role="dialog" aria-modal="true"></div>
    </section>
  </div>
</main>
<script>${raw(MINIAPP_BOOT)}</script>
</body>
</html>`);
}
