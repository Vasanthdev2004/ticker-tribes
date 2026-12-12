import { miniAppEmbed } from "../../lib/miniapp";
import { html, page, raw } from "../../lib/site/html";
import { MINIAPP_BOOT } from "../../lib/site/shell2";
import { tracks } from "../../public/race/engine.js";

// A Farcaster card should open the same board or handoff as the browser URL.
// Only include recognized public fields. Never echo arbitrary query values.
function sharePath(params: URLSearchParams) {
  const relay = params.get("relay") ?? "";
  const run = params.get("run") ?? "";
  if (relay === "start") return "/race?relay=start";
  if (/^[a-f0-9]{24}$/.test(relay)) {
    return "/race?relay=" + relay + (/^[a-f0-9]{24}$/.test(run) ? "&run=" + run : "");
  }
  if (!params.has("board")) return "/race";
  const army = params.get("army")?.toUpperCase();
  const level = params.get("difficulty") ?? "";
  const query = new URLSearchParams();
  if (army && tracks.some(t => t.stock === army)) query.set("army", army);
  query.set("board", "1");
  if (["easy", "medium", "hard", "online"].includes(level)) query.set("difficulty", level);
  return "/race?" + query;
}

// The garage owns the full viewport and all key events. Keep the site's mini app
// handoff, but leave out the scrolling shell, live indexer and wallet scripts.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const url = new URL(req.url);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? url.origin).replace(/\/$/, "");
  const relay = url.searchParams.has("relay");
  const title = relay ? "Pass the Wheel · NVDAc relay · Ticker Tribes" : "Race the Weekend 3D · Ticker Tribes";
  const description = relay
    ? "One car. Two drivers. One lap. An NVDAc holder drives the opening leg on Palm Coast and a guest finishes without a wallet."
    : "Drive three circuits shaped by the NVDA, TSLA and SNDK army scores from the December 4–6 Weekend War. Find a public race, invite friends or set a global time. No wallet needed.";
  const embed = { origin, url: sharePath(url.searchParams), image: "/race/cover.jpg",
    button: relay ? "Pass the Wheel" : url.searchParams.has("board") ? "View leaderboard" : "Race the Weekend" };
  return page(html`<html lang="en" data-type="software" data-ground="sky" data-motion data-radius="soft" data-buttons="pill">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#0a0b0d">
  <meta name="page-type" content="software">
  <meta name="site-kind" content="gaming">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${origin}/race/cover.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="fc:miniapp" content="${miniAppEmbed(embed)}">
  <meta name="fc:frame" content="${miniAppEmbed(embed, true)}">
  <link rel="icon" href="/tribes/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/race/urbanist.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/race/dmmono.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/system.css">
  <link rel="stylesheet" href="/assets/motion/motion.css">
  <link rel="stylesheet" href="/race/game.css">
  <link rel="stylesheet" href="/race/debrief.css">
  <link rel="stylesheet" href="/race/scout.css">
  <script>document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)</script>
  <script type="module" src="/assets/system.js"></script>
  <script type="module" src="/assets/motion/motion.js"></script>
  <script type="module" src="/race/game.js"></script>
</head>
<body>
<noscript>Enable JavaScript to race or <a href="/">return to Ticker Tribes</a>.</noscript>
<!-- Gaming. Film framing with the live course, Ticker Tribes’ Base blue and white, Urbanist + DM Mono.
     Compact navigation, pill controls and stock sky. Letters assemble on the event title. -->
<main id="game" tabindex="-1" aria-label="Race the Weekend arcade racer">
  <section class="layer hero" id="stage" data-enter aria-label="Race the Weekend">
    <div id="world" class="layer" aria-hidden="true">
      <canvas id="screen"></canvas>
      <canvas id="effects"></canvas>
    </div>
    <div id="home" class="wrap" role="group" aria-label="Garage">
      <a class="skip" href="#start">Skip to start race</a>
      <header id="top">
        <a class="brand" href="/" aria-label="Back to Ticker Tribes">
          <img src="/tribes/favicon.svg" width="26" height="26" alt=""><span>Ticker Tribes</span>
        </a>
        <nav id="net" aria-label="Racing">
          <span aria-current="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18v-6l2-5q.3-1 2-1h10q1.7 0 2 1l2 5v6H3Zm0-6h18M6 15h2m8 0h2M2 10h2m16 0h2M5 18v2m14-2v2"/></svg>Garage</span>
          <button id="multiplayer"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 6 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m3 3q3 1 3 6"/></svg>Multiplayer</button>
          <button id="leaderboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3v1q0 5 5 5m9-6h4v1q0 5-5 5m-4 2v6m-4 0h8"/></svg>Leaderboard</button>
        </nav>
        <div id="tools">
          <button class="icon" id="help" aria-label="How to play" title="How to play"></button>
          <button class="icon" id="sound" aria-label="Toggle audio"></button>
          <button class="icon" id="fullscreen" hidden aria-label="Enter fullscreen"></button>
        </div>
      </header>
      <div id="showroom">
        <div id="identity">
          <div id="event" data-moment="letters-assemble" data-moment-opts='{"heading":".micro","spread":0.4}'>
            <i aria-hidden="true"></i><span class="micro">Base / Stocks Maxxing</span>
          </div>
          <h1>
            <svg id="wordmark" viewBox="7 1 389 126" aria-hidden="true"></svg>
            <span class="sr-only">Race the Weekend, an arcade racing game</span>
          </h1>
          <div id="route" aria-live="polite">
            <div class="course-title"><strong id="location"></strong><span id="ticker" class="mono"></span>
              <svg id="spark" viewBox="0 0 153 35" role="img" aria-label="Weekend army score chart"></svg>
            </div>
            <div id="specs">
              <span><small>Distance</small><strong id="stat"></strong></span>
              <span><small>Class</small><strong id="tier"></strong></span>
              <span><small id="recordLabel">Best time</small><strong id="bestTime"></strong></span>
            </div>
          </div>
        </div>
        <div id="livery">
          <span id="paintLabel" class="micro"></span>
          <div id="garage" role="group" aria-label="Car paint"></div>
        </div>
        <div id="rotate" hidden><svg viewBox="0 0 28 20" aria-hidden="true"><path d="M9 13C-3 12 0 4 14 4s17 8 5 9m-13-3 3 3-3 3"/></svg>Drag to rotate</div>
      </div>
      <div id="grid">
        <div id="selection">
          <div class="row section-label">
            <button id="explore" aria-label="Explore map" class="micro" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15"/></svg>
              Explore map
            </button><span id="selectLabel" class="micro">Select circuit</span>
            <div id="stepTrack">
              <button class="arr" id="prev" aria-label="Previous track"></button>
              <span id="trackCount" class="mono"></span>
              <button class="arr" id="next" aria-label="Next track"></button>
            </div>
          </div>
          <div id="circuits" role="group" aria-label="Circuit"></div>
        </div>
        <div id="goarea">
          <div class="row section-label">
            <span class="micro">Race mode</span>
            <button id="ghostBtn" hidden>Ghosts</button>
          </div>
          <div id="mode" role="group" aria-label="Race mode">
            <button id="gridMode"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0"/></svg>Grid race</button>
            <button id="trialMode"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v4m7 2 2-2m-9 8 3-3"/></svg>Time trial</button>
          </div>
          <button id="start" class="primary btn btn--primary btn--xl">
            <span>Start race</span><svg viewBox="0 0 36 22" fill="currentColor" aria-hidden="true">
              <path d="M0 1h8l8 10-8 10H0l8-10zm12 0h8l8 10-8 10h-8l8-10zm12 0h4l8 10-8 10h-4l8-10z"/>
            </svg>
          </button>
        </div>
      </div>
      <input id="rivalFile" type="file" accept=".json,application/json" hidden>
    </div>
    <div id="scout" class="layer" role="group" aria-label="Explore circuit" hidden>
      <div class="scout-head">
        <button id="scoutBack" class="secondary">Garage</button>
        <div class="scout-map">
          <svg viewBox="-8 -8 236 136" aria-label="Route and current position" role="img">
            <path id="scoutPath"></path><path id="scoutTravel"></path>
            <circle id="scoutPin" r="5"></circle>
          </svg>
        </div>
      </div>
      <div class="scout-dock">
        <div class="scout-course"><div class="micro" id="scoutTrack"></div><h2 id="scoutArea"></h2></div>
        <div class="scout-info"><b id="scoutGate"></b><span id="scoutAdvice"></span></div>
        <div class="scout-strip">
          <div class="scout-head mono"><b id="scoutScore"></b><span id="scoutDistance"></span></div>
          <div class="scout-chart">
            <svg viewBox="0 0 510 54" preserveAspectRatio="none" aria-hidden="true"></svg>
            <input type="range" id="scoutPosition" min="0" step="2" value="0" aria-label="Distance along the circuit">
          </div>
        </div>
        <div class="scout-actions">
          <button id="tour" class="secondary">Fly over</button>
          <button id="scoutLaunch" class="primary">Start race</button>
        </div>
      </div>
    </div>
    <div id="hud" class="layer" role="group" aria-label="Race instruments" hidden>
      <div id="liveGap" class="micro" hidden></div>
      <div id="trade">
        <div class="row mono"><b id="asset"></b><b id="points"></b></div>
        <svg viewBox="0 0 153 35" id="minichart"></svg>
        <div id="barTime" class="mono"></div>
      </div>
      <div id="rally"><span id="chain" class="micro"></span><div id="candles" aria-hidden="true"><i></i><i></i><i></i></div></div>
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
        <div class="micro" id="gear">KM/H</div><div id="revMeter"></div>
      </div>
      <div id="hint"><kbd>←</kbd><kbd>→</kbd> Steer <kbd>↓</kbd> Brake <kbd>Space</kbd> Boost</div>
      <div class="row" id="touch">
        <div class="pad">
          <button id="left" aria-label="Left"></button><button id="right" aria-label="Right"></button>
        </div>
        <div class="pad"><button id="brake">Brake</button><button id="nitro">Boost</button></div>
      </div>
    </div>
    <div id="overlay" class="layer" hidden>
      <div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-label="Race menu"></div>
    </div>
  </section>
</main>
<script>${raw(MINIAPP_BOOT)}</script>
</body>
</html>`);
}
