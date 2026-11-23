import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { ReferralCapture } from "@/components/ReferralCapture";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "WhoCasted? — Daily Social Guessing Game",
  description:
    "Guess which Farcaster friend authored each cast. 10 rounds. 1 USDC. Daily bragging rights.",
  openGraph: {
    title: "WhoCasted?",
    description: "Can you guess who said it?",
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
