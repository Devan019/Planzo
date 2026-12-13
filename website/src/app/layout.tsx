
import type { Metadata } from "next";
import {
  Cormorant_Garamond,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from "next/font/google";

import { AdminAiAgentLauncher } from "@/components/admin/admin-ai-agent-launcher";
import { AppBackground } from "@/components/layout/app-background";
import { Navbar } from "@/components/layout/navbar";
import { PageTransition } from "@/components/layout/page-transition";
import { AuthProvider } from "@/components/providers/auth-provider";

import "./globals.css";
import { Footer } from "@/components/layout/footer";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Planzo — Event Management System",
  description:
    "Production-ready foundation for the Planzo Event Management System built with Next.js, TypeScript, Tailwind CSS, and MongoDB.",
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${cormorant.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="relative flex min-h-full flex-col text-foreground">
        <AppBackground />

        <AuthProvider>
          <PageTransition>
            <Navbar />

            <main className="flex flex-1 flex-col">
              {children}
            </main>

            <AdminAiAgentLauncher />
            <Footer/>
          </PageTransition>
        </AuthProvider>
      </body>
    </html>
  );
}
