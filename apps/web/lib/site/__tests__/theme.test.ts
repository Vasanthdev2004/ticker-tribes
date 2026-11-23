import { describe, expect, it } from "vitest";

import { footer, shell } from "../shell";
import { html } from "../html";
import { THEME_BOOT, THEME_KEY } from "../theme";

const o = { title: "T", description: "D", home: "/" as const };
const page = shell(o, html`<main id="top"></main>`, footer(o, { h2: "H", line: "L" })).value;

describe("theme", () => {
  it("sets the stored theme before the stylesheets, with the script unescaped", () => {
    expect(page).toContain(`<script>${THEME_BOOT}</script>`);
    expect(page.indexOf(THEME_BOOT)).toBeLessThan(page.indexOf('rel="stylesheet"'));
    expect(THEME_BOOT).toContain(`'${THEME_KEY}'`);
  });
  it("is dark unless the visitor picked light", () => {
    expect(page).not.toMatch(/<html[^>]*data-theme/);
    expect(page).toContain(':root[data-theme="light"]');
  });
  it("has one theme button in the nav", () => {
    expect(page.match(/<button[^>]*data-theme-toggle/g)).toHaveLength(1);
    expect(page).toContain('aria-label="Switch to the light theme"');
  });
});
