import type { Config } from "tailwindcss";

const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // The neutrals are variables set in app/(account)/globals.css; they flip with html[data-theme].
      colors: {
        base: {
          blue: "#0052FF",
          dark: v("page"),
          gray: v("panel"),
          card: v("card"),
          light: "#F5F5F5",
        },
        white: v("white"),
        black: v("black"),
        "on-accent": "#ffffff",
        gray: { 200: v("gray-200"), 300: v("gray-300"), 400: v("gray-400"), 500: v("gray-500"), 600: v("gray-600"), 700: v("gray-700"), 800: v("gray-800") },
        amber: { 100: v("warn"), 200: v("warn") },
        yellow: { 300: v("warn") },
        red: { 100: v("danger-soft"), 400: v("danger") },
        green: { 400: v("ok") },
      },
      fontFamily: {
        sans: ["Reddit Sans", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
