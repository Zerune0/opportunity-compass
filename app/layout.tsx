import type { Metadata, Viewport } from "next";
import { Bungee, Chivo, Silkscreen } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/rpg";
import { MonitoringStart } from "@/components/MonitoringStart";
import "./globals.css";
import { PwaRegister } from "./pwa-register";

export const metadata: Metadata = {
  title: "Opportunity Compass",
  description:
    "Helps students without resources or connections find real opportunities, understand eligibility and real-world barriers, and pick a growth route that works.",
};

export const viewport: Viewport = {
  themeColor: "#0c0712",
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
  { href: "/connect", label: "Connect" },
  { href: "/data", label: "Your data" },
];

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bungee.variable} ${chivo.variable} ${silkscreen.variable}`}>
      <body className="min-h-screen antialiased">
        <PwaRegister />
        <header className="shell-bar crt print:hidden">
          <nav className="shell-bar__inner" aria-label="Main navigation">
            <Link href="/" className="shell-mark">
              Opportunity Compass
            </Link>
            <SiteNav items={navItems} />
          </nav>
        </header>
        <main className="shell-main">{children}</main>
        <MonitoringStart />
      </body>
    </html>
  );
}
