import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./app.css";

export const metadata: Metadata = {
  title: "INHERIT — Digital inheritance protocol",
  description: "Programmable inheritance vaults for your digital assets on Solana. Decide who receives them, when they become available and how your legacy continues.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080808",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
