import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { MiniAppBoot } from "@/components/MiniAppBoot";
import { ReferralCapture } from "@/components/ReferralCapture";
import { RememberWallet } from "@/components/RememberWallet";
import { appOrigin, miniAppEmbed } from "@/lib/miniapp";
import { THEME_BOOT } from "@/lib/site/theme";

const EMBED = { origin: appOrigin(), url: "/account", image: "/og?embed=1", button: "Join an army" };

export const metadata: Metadata = {
  title: "Ticker Tribes",
  description:
    "Pick your stock. Join its army. Prove it onchain. Tokenized stocks on Base, non-US only.",
  // the share image is the generated picture at /og (app/og/route.tsx), as on the site pages
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  openGraph: {
    title: "Ticker Tribes",
    description: "Pick your stock. Join its army.",
    type: "website",
    images: [{ url: "/og", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og"] },
  // a link to the join page shared in a Farcaster cast opens it as a mini app (lib/miniapp.ts)
  other: {
    "fc:miniapp": miniAppEmbed(EMBED),
    "fc:frame": miniAppEmbed(EMBED, true),
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* before the first paint: the theme chosen on the site pages (light unless "dark" was picked) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* the site pages' type (lib/site/shell2.ts): Geist and Geist Mono */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap"
        />
      </head>
      <body>
        <Providers>
          <ReferralCapture />
          <MiniAppBoot />
          <RememberWallet />
          <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <footer className="border-t border-white/10 py-10 text-sm text-gray-400">
              <div className="mx-auto flex w-full max-w-[1264px] flex-wrap justify-between gap-x-8 gap-y-3 px-5 sm:px-8">
                <span>© 2026 Ticker Tribes &nbsp; Not available to US persons. Not investment advice.</span>
                <span className="flex flex-wrap gap-4">
                  <a className="text-white hover:underline" href="/">Home</a>
                  <a className="text-white hover:underline" href="/war">War Room</a>
                  <a className="text-white hover:underline" href="/race">Race the Weekend</a>
                  {process.env.TICKER_CUPS ? <a className="text-white hover:underline" href="/cups">Cups</a> : null}
                  {process.env.TICKER_DROPS ? <a className="text-white hover:underline" href="/drops">Drops</a> : null}
                  <a className="text-white hover:underline" href="/ranks">Ranks</a>
                  <a className="text-white hover:underline" href="/stats">Stats</a>
                  <a className="text-white hover:underline" href="https://github.com/Vasanthdev2004/ticker-tribes">Code on GitHub</a>
                </span>
              </div>
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
