import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { ReferralCapture } from "@/components/ReferralCapture";
import { THEME_BOOT } from "@/lib/site/theme";

const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500"] });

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
      </head>
      <body className={plex.className}>
        <Providers>
          <ReferralCapture />
          <div className="min-h-screen flex flex-col">
            <Header />
            <main className="flex-1">{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
