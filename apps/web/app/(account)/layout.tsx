import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { ReferralCapture } from "@/components/ReferralCapture";
import { THEME_BOOT } from "@/lib/site/theme";

export const metadata: Metadata = {
  title: "Ticker Tribes",
  description:
    "Pick your stock. Join its army. Prove it onchain. Tokenized stocks on Base, non-US only.",
  openGraph: {
    title: "Ticker Tribes",
    description: "Pick your stock. Join its army.",
    type: "website",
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
        {/* before the first paint: the theme chosen on the site pages (dark unless "light" was picked) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* the site pages' type (lib/site/shell.ts): Reddit Sans and JetBrains Mono */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Reddit+Sans:wght@400..700&family=JetBrains+Mono:wght@400..500&display=swap"
        />
      </head>
      <body>
        <Providers>
          <ReferralCapture />
          <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <footer className="border-t border-white/10 bg-[rgb(var(--c-foot))] py-8 text-sm text-gray-400">
              <div className="mx-auto flex w-full max-w-[1440px] flex-wrap justify-between gap-x-8 gap-y-3 px-6 lg:px-20">
                <span>© 2026 Ticker Tribes &nbsp; Not available to US persons. Not investment advice.</span>
                <span className="flex flex-wrap gap-4">
                  <a className="text-white hover:underline" href="/">Home</a>
                  <a className="text-white hover:underline" href="/war">War Room</a>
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
