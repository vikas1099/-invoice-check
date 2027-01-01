import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Invoice Check",
  description: "Read supplier invoices, check them and catch duplicates before they are paid.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">Invoice Check</Link>
          <p>Demo: use made-up invoices only. Uploads are visible to anyone with this link and are read by Google Gemini.</p>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
