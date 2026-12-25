import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Geist, Geist_Mono } from "next/font/google";
import { A11Y_SCRIPT } from "@/lib/prefs";
import { NEW_YEAR_SCRIPT, NEW_YEAR_STYLE } from "@/lib/newyear-soon";
import { LastPage } from "@/components/LastPage";
import { DebugRecorder } from "@/components/DebugRecorder";
import { SkipLink } from "@/components/SkipLink";
import { Toaster } from "@/components/Toaster";
import { JellyPress } from "@/components/JellyPress";
import { ConfirmHost } from "@/components/Confirm";
import { MistHost } from "@/components/MistHost";
import { NameGate } from "@/components/NameGate";
import { NewYearGate } from "@/components/newyear/NewYearHost";
import { VerifyGate } from "@/components/VerifyGate";
import { AssistantShowLayer } from "@/components/teacher/AssistantShow";
import "./globals.css";
import "./a11y.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Only used when someone picks "Easier-to-read font" in Settings → Accessibility.
const readable = Atkinson_Hyperlegible({ variable: "--font-readable", subsets: ["latin"], weight: ["400", "700"], preload: false });

// On a phone the keyboard makes the page shorter (Android), so a card's bottom bar stays in view above it while typing.
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content" };

export const metadata: Metadata = {
  title: "Questhand",
  description: "Lessons as decks of cards. Teachers deal each week; every student gets a hand of their own.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} ${readable.variable} h-full antialiased`}>
      <head>
        {/* Theme, text size and the other Accessibility choices, before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: A11Y_SCRIPT }} />
        {/* The New Year welcome, if it's to come: the page starts dark instead of being seen first. */}
        <style dangerouslySetInnerHTML={{ __html: NEW_YEAR_STYLE }} />
        <script dangerouslySetInnerHTML={{ __html: NEW_YEAR_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <SkipLink />
        {/* The page itself. Larger text (Settings → Accessibility) enlarges this, not the menus and dialogs laid over it,
            which measure where to sit and would otherwise land off by the same factor. */}
        <div className="qh-page flex min-h-full flex-1 flex-col">{children}</div>
        <Toaster />
        <JellyPress />
        <NameGate />
        <VerifyGate />
        <NewYearGate />
        <ConfirmHost />
        <MistHost />
        <AssistantShowLayer />
        <LastPage />
        <DebugRecorder />
      </body>
    </html>
  );
}
