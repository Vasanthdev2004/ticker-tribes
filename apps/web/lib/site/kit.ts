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

// Stripes and officer bars share a cut face on the upper left.
const stripe = (y: number) => html`<g transform="translate(0 ${y})">
  <path d="M12 7 24 0l12 7v5L24 5l-12 7Z"/>
  <path class="tt-insignia__light" d="M12 7 24 0v5l-12 7Z"/>
</g>`;

const bar = (x: number) => html`<g transform="translate(${x} 0)">
  <path d="M0 14 3 11h5v22l-3 3H0Z"/>
  <path class="tt-insignia__light" d="m0 14 3-3v22l-3 3Z"/>
</g>`;

const rankMarks = [
  // Recruit wears an open ring before earning a stripe.
  html`<circle cx="24" cy="24" r="6.5" fill="none" stroke="currentColor" stroke-width="3.5"/>`,
  stripe(18),
  html`${stripe(14)}${stripe(22)}`,
  html`${stripe(10)}${stripe(18)}${stripe(26)}`,
  bar(20),
  html`${bar(14)}${bar(26)}`,
  // Major's oak leaf has a central fold and a short stem.
  html`<path d="m24 7 5 7-1 5 6-4 1 5-4 6 5-1-3 6-7 2-2 6-2-6-7-2-3-6 5 1-4-6 1-5 6 4-1-5Z"/>
    <path class="tt-insignia__light" d="m24 7 0 26-2 0-7-2-3-6 5 1-4-6 1-5 6 4-1-5Z"/>`,
  // General's stepped wings frame a single faceted star.
  html`<path d="m1 13 14 4 3 16-8-4-2-4 7 2-1-3-8-3-2-4 9 3-1-2-9-3Z
    M47 13l-14 4-3 16 8-4 2-4-7 2 1-3 8-3 2-4-9 3 1-2 9-3Z"/>
    <path d="m24 9 4.2 9.1 10 1-7.5 6.8 2.2 10-8.9-5.2-8.9 5.2 2.2-10-7.5-6.8 10-1Z"/>
    <path class="tt-insignia__light" d="m24 9 0 14-4.2-4.9Zm0 14 14.2-3.9-7.5 6.8Zm0 0 8.9 12.9-8.9-5.2Zm0 0-8.9 12.9 2.2-10Zm0 0L9.8 19.1l10-1Z"/>`,
] as const;

/** A decorative crest paired with its rank name by the caller. */
export function insignia(level: number, size = 40): Raw {
  return html`<svg class="tt-insignia" data-level="${level}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true" focusable="false">
    <path class="tt-insignia__shield" d="m24 2 16 6v19c0 7-9 14-16 18C17 41 8 34 8 27V8Z"/>
    ${rankMarks[level] ?? rankMarks[0]}
  </svg>`;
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
    ? html`<span class="tt-logo tt-logo--${size}${l.wide ? " is-wide" : ""}" aria-hidden="true"><img src="${l.src}" alt="" width="32" height="32" loading="lazy" decoding="async"></span>`
    : html`<span class="tt-logo tt-logo--${size} is-type" style="--brand: ${l.colour}" aria-hidden="true">${ticker}</span>`;
}
