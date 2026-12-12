import type { Metadata } from "next";
import "./globals.css";
import "./wallet-pages.css";
import { footerColumns, LEGAL_LINE } from "@/lib/site/navigation";
import { relayEnabled } from "@/lib/relay/config";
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
  icons: { icon: "/tribes/favicon.svg" },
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
    <html lang="en" className="tt-wallet" suppressHydrationWarning>
      <head>
        {/* before the first paint: the theme chosen on the site pages (light unless "dark" was picked) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <link rel="preload" href="/tribes/geist.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/vendor/lenis.min.js" as="script" />
        <link rel="preload" href="/v2.js" as="script" />
        <link rel="stylesheet" href="/tribes/navigation.css" />
      </head>
      <body>
        <a className="v2-skip" href="#top">Skip to content</a>
        <Providers>
          <ReferralCapture />
          <MiniAppBoot />
          <RememberWallet />
          <div className="flex min-h-screen flex-col">
            <Header relayEnabled={relayEnabled()} />
            <main className="flex-1" id="top" tabIndex={-1}>{children}</main>
            <footer className="v2-footer">
              <div className="v2-footer__cols">
                {footerColumns("/").map(({ title, links }) => (
                  <div key={title}>
                    <h3>{title}</h3>
                    {links.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
                  </div>
                ))}
                <p className="v2-footer__legal">{LEGAL_LINE}</p>
              </div>
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
