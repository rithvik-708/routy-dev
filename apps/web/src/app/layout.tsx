import type { Metadata, Viewport } from "next";
import { DM_Mono, DM_Sans, Manrope } from "next/font/google";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { GITHUB_URL, SITE_URL } from "@/lib/constants";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", weight: ["500", "600", "700", "800"] });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const dmMono = DM_Mono({ subsets: ["latin"], variable: "--font-dm-mono", weight: ["400", "500"] });

const title = "Routy: cut your LLM bill, keep the quality";
const description =
  "Routy shows where your LLM spend goes and which requests a cheaper model can handle at the same quality, measured on your own traffic. Then it routes those requests for you.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s · Routy" },
  description,
  applicationName: "Routy",
  keywords: [
    "LLM cost",
    "LLM spend audit",
    "LLM gateway",
    "LLM routing",
    "inference gateway",
    "OpenAI compatible",
    "model routing",
    "session affinity",
    "AI startups India",
    "Anthropic",
    "prompt caching",
  ],
  authors: [{ name: "Routy contributors", url: GITHUB_URL }],
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Routy",
    title,
    description,
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${dmSans.variable} ${dmMono.variable}`}>
      <body className="min-h-dvh">
        <MotionProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-sage focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-black"
          >
            Skip to content
          </a>
          <Navbar />
          <main id="main">{children}</main>
          <Footer />
        </MotionProvider>
      </body>
    </html>
  );
}
