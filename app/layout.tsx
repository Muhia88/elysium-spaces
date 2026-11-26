import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
});

const display = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500"],
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#060606",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://elysiumspaces.com"),
  title: {
    default: "Elysium Spaces — Virtual Tours & Immersive Property Design",
    template: "%s · Elysium Spaces",
  },
  description:
    "Turn photographs into walkable 3D tours, and design residences from the lot line in. Elysium Spaces is the virtual-tour and property-design studio for agents, developers and discerning sellers.",
  keywords: [
    "virtual tours",
    "3D property tours",
    "real estate visualization",
    "virtual staging",
    "luxury real estate",
    "3D floor plans",
  ],
  openGraph: {
    type: "website",
    siteName: "Elysium Spaces",
    title: "Elysium Spaces — Virtual Tours & Immersive Property Design",
    description:
      "Turn photographs into walkable 3D tours, and design residences from the lot line in.",
    locale: "en_US",
  },
  twitter: { card: "summary_large_image", title: "Elysium Spaces", creator: "@elysiumspaces" },
  icons: { icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23060606'/%3E%3Cpath d='M8 8h16v3H11v10h13v3H8z' fill='%23b76e79'/%3E%3C/svg%3E" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${grotesk.variable} ${display.variable} ${mono.variable}`}>
      <body className="grain font-sans min-h-screen bg-void text-bone antialiased selection:bg-rosegold selection:text-void">
        {children}
        <Toaster />
      </body>
    </html>
  );
}

