import type { Metadata } from "next";
import { WalletProvider } from "@/components/WalletProvider";
import "./globals.css";

export const metadata: Metadata = { title: "Swift Invoice — AI invoices on Solana", description: "Create AI-assisted invoices and verify devnet payments on Solana.", icons: { icon: "/swift-invoice-logo.svg" }, openGraph: { title: "Swift Invoice", description: "AI-assisted invoices. Instant Solana payments.", images: ["/swift-invoice-banner.svg"] } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WalletProvider>{children}</WalletProvider></body></html>;
}
