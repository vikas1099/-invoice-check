import type { Metadata } from "next";
import { Anek_Latin } from "next/font/google";
import Link from "next/link";
import Toaster from "@/components/Toaster";
import "./globals.css";
import "./dashboard.css";
import "./invoice.css";

// latin-ext holds the rupee sign. The font is downloaded at build time and served by this app.
const font = Anek_Latin({ subsets: ["latin", "latin-ext"], display: "swap" });

export const metadata: Metadata = {
  title: "Invoice Check",
  description: "Read supplier invoices, check them and catch duplicates before they are paid.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={font.className}>
      <body>
        <header className="topbar">
          <Link href="/" className="brand">Invoice Check</Link>
          <p>Demo: use made-up invoices only. Uploads are visible to anyone with this link and are read by Google Gemini.</p>
        </header>
        <main>{children}</main>
        <Toaster />
      </body>
    </html>
  );
}
