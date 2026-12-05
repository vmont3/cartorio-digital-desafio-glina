import type { Metadata } from "next";
import "./globals.css";


export const metadata: Metadata = {
  title: "Cartório Digital · Sucessão Auditável",
  description:
    "Protótipo educacional de registro, comprovação e decisão auditável de sucessão de cotas fictícias.",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-graphite text-white antialiased">{children}</body>
    </html>
  );
}
