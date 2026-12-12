import { FOUNDING_STOCKS } from "@ticker-tribes/shared";

/** Both the HTML routes and the wallet layout use the same destinations, even on the homepage. */
export function navigation(path: string, relayEnabled: boolean) {
  const section = path.split(/[/?#]/, 2)[1];
  const link = (label: string, href: string, current = false) => ({ label, href, current });
  const home = path === "/" ? "" : "/";
  const primary = [
    link("Armies", home + "#armies", section === "army" || section === "account"),
    link("Stocks", "/stocks", section === "stocks"),
    link("Weekend War", "/war", section === "war"),
    link("Race", "/race", section === "race" || (section === "relay" && !relayEnabled)),
    link("Drops", "/drops", section === "drops"),
    link("Ranks", "/ranks", section === "ranks"),
    link("Proof", "/proof", section === "proof"),
  ];
  const more = [
    link("Stockholder Cups", "/cups", section === "cups"),
    link("Stats", "/stats", section === "stats"),
    ...(relayEnabled ? [link("Pass the Wheel", "/race?relay=start", section === "relay")] : []),
    link("Questions", home + "#questions"),
  ];
  return { primary, more };
}

export type NavigationLink = ReturnType<typeof navigation>["primary"][number];

export function footerColumns(home: "" | "/") {
  const armies = FOUNDING_STOCKS.map(({ ticker }) => [ticker + " Army", "/army/" + ticker]);
  return [
    { title: "Armies", links: armies.slice(0, 5) },
    { title: "More armies", links: armies.slice(5) },
    { title: "Community", links: [
      ["Explore stocks", "/stocks"],
      ["Weekend War", "/war"], ["Race the Weekend", "/race"], ["Drops", "/drops"],
      ["Stockholder Cups", "/cups"], ["Ranks", "/ranks"],
    ] },
    { title: "Resources", links: [
      ["Stats", "/stats"], ["Technical proof", "/proof"], ["Questions", home + "#questions"],
      ["Code on GitHub", "https://github.com/Vasanthdev2004/ticker-tribes"],
    ] },
  ];
}

export const LEGAL_LINE = "© 2026 Ticker Tribes. Not available to US persons. Not investment advice. Stock names, tickers and logos are trademarks of their owners.";
