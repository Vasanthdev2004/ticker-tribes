"use client";

import { useEffect, useState } from "react";

import { THEME_KEY } from "@/lib/site/theme";

/** The same switch as the site pages' nav button: html[data-theme="light"], remembered in localStorage. */
export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === "light"), []);

  const flip = () => {
    const next = !light;
    if (next) document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(THEME_KEY, next ? "light" : "dark");
    } catch {
      // private mode: the choice lasts for this page only
    }
    setLight(next);
  };

  return (
    <button
      type="button"
      onClick={flip}
      aria-label={`Switch to the ${light ? "dark" : "light"} theme`}
      className="grid h-11 w-11 flex-none place-items-center rounded-full border border-white/15 text-white transition hover:bg-white/10 active:scale-95"
    >
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {light ? (
          <path d="M16.2 12.1A6.8 6.8 0 0 1 7.9 3.8a6.8 6.8 0 1 0 8.3 8.3z" />
        ) : (
          <>
            <circle cx="10" cy="10" r="3.4" />
            <path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}
