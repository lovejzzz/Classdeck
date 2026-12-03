import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { LastPage } from "@/components/LastPage";
import { SkipLink } from "@/components/SkipLink";
import { Toaster } from "@/components/Toaster";
import { ConfirmHost } from "@/components/Confirm";
import { NameGate } from "@/components/NameGate";
import { VerifyGate } from "@/components/VerifyGate";
import { AssistantShowLayer } from "@/components/teacher/AssistantShow";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Questhand",
  description: "Lessons as decks of cards. Teachers deal each week; every student gets a hand of their own.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SkipLink />
        {children}
        <Toaster />
        <NameGate />
        <VerifyGate />
        <ConfirmHost />
        <AssistantShowLayer />
        <LastPage />
      </body>
    </html>
  );
}
