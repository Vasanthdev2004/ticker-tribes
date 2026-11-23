/**
 * Tiny HTML templating for the server-rendered site pages (home, army, war, stats).
 * These pages are plain HTML driven by the design kit in public/assets (its scripts own the DOM), so they are
 * route handlers, not React. Interpolated values are escaped unless wrapped in raw().
 */

export class Raw {
  constructor(readonly value: string) {}
  toString() {
    return this.value;
  }
}

export const raw = (value: string) => new Raw(value);

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Part = Raw | string | number | null | undefined | false | Part[];

function render(part: Part): string {
  if (part === null || part === undefined || part === false) return "";
  if (Array.isArray(part)) return part.map(render).join("");
  if (part instanceof Raw) return part.value;
  return esc(part);
}

/** html`<p>${userText}</p>`: escapes every value; nest html`` results or raw() for markup. */
export function html(strings: TemplateStringsArray, ...values: Part[]): Raw {
  let out = "";
  strings.forEach((s, i) => {
    out += s + (i < values.length ? render(values[i]) : "");
  });
  return new Raw(out);
}

export function page(body: Raw, init: ResponseInit = {}): Response {
  return new Response(`<!doctype html>\n${body.value}`, {
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=30", ...init.headers },
  });
}
