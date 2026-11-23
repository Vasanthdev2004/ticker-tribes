import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { ReferralCapture } from "@/components/ReferralCapture";

const inter = Inter({ subsets: ["latin"] });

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
    <html lang="en">
      <body className={inter.className}>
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
