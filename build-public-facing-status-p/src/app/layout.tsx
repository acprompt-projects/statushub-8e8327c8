import type { Metadata } from "next";
import "./globals.css";

const ORG_NAME = process.env.NEXT_PUBLIC_ORG_NAME || "StatusHub";
const ORG_URL = process.env.NEXT_PUBLIC_ORG_URL || "";
const PRIMARY_COLOR = process.env.NEXT_PUBLIC_PRIMARY_COLOR || "#4f46e5";

export const metadata: Metadata = {
  title: `${ORG_NAME} — System Status`,
  description: `Live status and incident tracking for ${ORG_NAME}`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style>{`:root{--primary:${PRIMARY_COLOR}}`}</style>
        {ORG_URL && <link rel="icon" href={`${ORG_URL}/favicon.ico`} />}
      </head>
      <body className="bg-gray-50 text-gray-900 antialiased min-h-screen">{children}</body>
    </html>
  );
}