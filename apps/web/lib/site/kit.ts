/**
 * Shared pieces of the data pages (War Room, ranks, army, stats, soldier): the lit page hero on the same
 * gradient-mesh ground as the home page's War Room window, the glass stat tiles, panels, the podium and the
 * rank insignia. Every number passed in comes from the indexer; with no data the pages show zeros.
 */
import { RANKS, type Rank } from "@ticker-tribes/shared";

import { stockLogo } from "../stock-logos";

import { html, raw, type Raw } from "./html";

type Content = Raw | string | number;

export interface Stat {
  label: Content;
  value: Content;
  note?: Content;
}

const MESH = '{"bg":"#050b22","surface":"#0b2a8f","accent":"#0052ff","ink":"#f4f6fa","muted":"#7f9bff"}';

/** The page's first band: crumb, h1, lead and actions on the lit ground, an optional picture beside, stat tiles under. */
export function pageHero(o: { crumb: Content; title: Content; lead?: Content; actions?: Raw; side?: Raw; stats?: Stat[]; seed?: number }): Raw {
  return html`<header class="tt-phero" data-enter>
  <div class="tt-phero__fx" data-fx="gradient-mesh" data-fx-palette='${raw(MESH)}' data-fx-seed="${o.seed ?? 7}" aria-hidden="true"></div>
  <div class="wrap tt-phero__in${o.side ? " has-side" : ""}">
    <div class="tt-phero__text">
      <p class="tt-phero__crumb">${o.crumb}</p>
      <h1>${o.title}</h1>
      ${o.lead ? html`<p class="tt-phero__lead">${o.lead}</p>` : ""}
      ${o.actions ? html`<div class="btn-row">${o.actions}</div>` : ""}
    </div>
    ${o.side ? html`<div class="tt-phero__side">${o.side}</div>` : ""}
  </div>
  ${o.stats?.length ? html`<div class="wrap"><dl class="tt-glass" style="--n: ${o.stats.length}">${o.stats.map((s) => html`<div><dt>${s.label}</dt><dd>${s.value}</dd>${s.note !== undefined ? html`<p>${s.note}</p>` : ""}</div>`)}</dl></div>` : ""}
</header>`;
}

/** A titled panel on the surface colour. */
export function panel(title: Content, body: Raw, o: { cls?: string; aside?: Content } = {}): Raw {
  return html`<section class="tt-panel${o.cls ? ` ${o.cls}` : ""}">
  <div class="tt-panel__head"><h2>${title}</h2>${o.aside !== undefined ? html`<span class="tt-panel__aside">${o.aside}</span>` : ""}</div>
  ${body}
</section>`;
}

/**
 * The rank insignia: Recruit a ring, Private to Sergeant one to three chevrons, Lieutenant to General one to
 * four stars. Drawn in currentColor so it takes the rank's tone from CSS.
 */
export function insignia(level: number, size = 40): Raw {
  const chevron = (y: number) => `<path d="M8 ${y + 8} L20 ${y} L32 ${y + 8}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  const star = (cx: number, cy: number, r: number) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="currentColor"/>`;
  };
  let body = "";
  if (level === 0) body = '<circle cx="20" cy="20" r="9" fill="none" stroke="currentColor" stroke-width="3"/>';
  else if (level <= 3) {
    const top = 20 - (level * 7) / 2 - 1;
    body = Array.from({ length: level }, (_, i) => chevron(top + i * 7)).join("");
  } else {
    const n = level - 3;
    const pos: [number, number][][] = [[[20, 20]], [[13, 20], [27, 20]], [[20, 12], [12, 26], [28, 26]], [[13, 13], [27, 13], [13, 27], [27, 27]]];
    body = pos[n - 1]!.map(([x, y]) => star(x, y, n === 1 ? 10 : 7)).join("");
  }
  return raw(`<svg class="tt-insignia" data-level="${level}" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`);
}

/** What a rank asks for, in words. */
export const rankNeeds = (r: Rank) =>
  r.level === 0 ? "Enlisted, before the first snapshot" : `${r.streak}-day hold streak${r.recruits ? `, ${r.recruits} ${r.recruits === 1 ? "recruit" : "recruits"}` : ""}`;

export { RANKS };

/** The first three, the winner in the middle and raised. */
export function podium(items: { place: number; head: Raw; big: Content; meta: Content; href?: string }[]): Raw {
  const order = [items[1], items[0], items[2]].filter(Boolean) as typeof items;
  return html`<ol class="tt-podium">${order.map(
    (x) => html`<li class="tt-podium__item is-${x.place}"><${raw(x.href ? "a" : "div")} class="tt-podium__card"${x.href ? raw(` href="${x.href}"`) : ""}>
      <span class="tt-podium__place">${x.place === 1 ? "1st" : x.place === 2 ? "2nd" : "3rd"}</span>
      <span class="tt-podium__head">${x.head}</span>
      <b class="tt-podium__big">${x.big}</b>
      <span class="tt-podium__meta">${x.meta}</span>
    </${raw(x.href ? "a" : "div")}></li>`,
  )}</ol>`;
}

/** The company's mark on a white tile (lib/stock-logos.ts); sizes sm 28, md 36, lg 56, xl 96. */
export function stockMark(ticker: string, size: "sm" | "md" | "lg" | "xl" = "md"): Raw {
  const l = stockLogo(ticker);
  return l.src
    ? html`<span class="tt-logo tt-logo--${size}${l.wide ? " is-wide" : ""}" aria-hidden="true"><img src="${l.src}" alt="" loading="lazy" decoding="async"></span>`
    : html`<span class="tt-logo tt-logo--${size} is-type" style="--brand: ${l.colour}" aria-hidden="true">${ticker}</span>`;
}
