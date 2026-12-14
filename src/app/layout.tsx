import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque, Martian_Mono } from "next/font/google";
import "./globals.css";
// One style file per wave stream, after the shared tokens.
import "./styles/tasks.css";
import "./styles/pulse.css";
import "./styles/news.css";
import "./styles/dossiers.css";

export const metadata: Metadata = { title: "Codesplosion Digest" };

// next/font downloads these at build time and serves them from this app, so pages make no third-party request.
const display = Bricolage_Grotesque({ subsets: ["latin"], axes: ["opsz"], variable: "--font-display", display: "swap" }); // variable weight covers 500, 700 and 800
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-body", display: "swap" });
const mono = Martian_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
