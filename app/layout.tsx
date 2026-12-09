import type { Metadata, Viewport } from "next";
import { Bungee, Chivo, Silkscreen } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { SiteNav } from "@/components/rpg";
import { DocumentLanguage, MainNavigation, SkipLink } from "@/components/rpg/site-language";
import { MAIN_CONTENT_ID } from "@/components/rpg/main-content";
import { MonitoringStart } from "@/components/MonitoringStart";
import "./globals.css";
import "./workspace-layout.css";
import "./arcade.css";
import { PwaRegister } from "./pwa-register";
import { isDemoMode } from "@/lib/data";

export const metadata: Metadata = {
  title: "Opportunity Compass",
  description:
    "Helps students without resources or connections find real opportunities, understand eligibility and real-world barriers, and pick a growth route that works.",
};

export const viewport: Viewport = {
  themeColor: "#0d0e19",
};

const bungee = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-bungee", display: "swap" });
const chivo = Chivo({ weight: ["400", "700", "900"], subsets: ["latin"], variable: "--font-chivo", display: "swap" });
const silkscreen = Silkscreen({ weight: "700", subsets: ["latin"], variable: "--font-silkscreen", display: "swap" });

const navItems = [
  { href: "/quests", label: "Quests" },
  { href: "/map", label: "Map" },
  { href: "/passport", label: "Passport" },
  { href: "/journal", label: "Journal" },
  { href: "/organizer", label: "Organizer" },
  // Connect is a local sample demo: production mode (isDemoMode() false) leaves it out of the navigation.
  ...(isDemoMode() ? [{ href: "/connect", label: "Connect" }] : []),
  { href: "/data", label: "Your data" },
];

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bungee.variable} ${chivo.variable} ${silkscreen.variable}`}>
      <body className="min-h-screen antialiased">
        <SkipLink />
        <PwaRegister />
        <DocumentLanguage />
        <header className="shell-bar print:hidden">
          <MainNavigation className="shell-bar__inner">
            <Link href="/" className="shell-mark" lang="en">
              <Image src="/arcade/compass-mark.webp" width={34} height={34} alt="" unoptimized priority />
              <span>Opportunity Compass</span>
            </Link>
            <SiteNav items={navItems} />
          </MainNavigation>
        </header>
        <main id={MAIN_CONTENT_ID} tabIndex={-1} className="shell-main">{children}</main>
        <MonitoringStart />
      </body>
    </html>
  );
}
