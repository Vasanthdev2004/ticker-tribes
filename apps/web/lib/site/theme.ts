/** The light and dark themes, shared by the site pages (lib/site/shell.ts) and the wallet pages (React). */
export const THEME_KEY = "tickertribes:theme";
export const THEME_COLOR = { dark: "#0a0b0d", light: "#f4f6fa" } as const;

/** Runs before the first paint, so a visitor who chose the light theme never sees a dark flash. Dark is the default. */
export const THEME_BOOT = `try{if(localStorage.getItem('${THEME_KEY}')==='light')document.documentElement.dataset.theme='light'}catch(e){}`;
