import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AdminAiAgentLauncher } from "@/components/admin/admin-ai-agent-launcher";
import { Navbar } from "@/components/layout/navbar";
import { AuthProvider } from "@/components/providers/auth-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Planzo — Event Management System",
  description:
    "Production-ready foundation for the Planzo Event Management System built with Next.js, TypeScript, Tailwind CSS, and MongoDB.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <AuthProvider>
          <Navbar />
          {children}
          <AdminAiAgentLauncher />
        </AuthProvider>
      </body>
    </html>
  );
}
