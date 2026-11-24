/** The light and dark themes, shared by the site pages (lib/site/shell.ts) and the wallet pages (React). */
export const THEME_KEY = "tickertribes:theme";
/** The last wallet connected on the wallet pages, lower case; "My army" (/me) opens its soldier page. */
export const WALLET_KEY = "tickertribes:wallet";
export const THEME_COLOR = { dark: "#0a0b0d", light: "#ffffff" } as const;

/**
 * Runs before the first paint. Light is the default; "dark" is remembered. The attribute is always set, so styles
 * may test either value.
 */
export const THEME_BOOT = `try{document.documentElement.dataset.theme=localStorage.getItem('${THEME_KEY}')==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}`;
