import type { Metadata } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

// Satoshi by Indian Type Foundry — Fontshare Free Font Licence (src/fonts/FFL.txt)
const satoshi = localFont({
  src: "../fonts/Satoshi-Variable.woff2",
  variable: "--font-satoshi",
  weight: "300 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "OGWAMA · Insider",
  description: "Ogun State Waste Management Agency — operations, payments and oversight (prototype).",
  icons: { icon: "/brand/ogwama-mark.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${satoshi.variable} antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
