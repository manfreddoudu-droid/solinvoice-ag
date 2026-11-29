"use client";
import { useMemo } from "react";
import { ConnectionProvider, WalletProvider as AdapterProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { DEVNET_RPC } from "@/lib/config";
import "@solana/wallet-adapter-react-ui/styles.css";

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return <ConnectionProvider endpoint={DEVNET_RPC}><AdapterProvider wallets={wallets} autoConnect><WalletModalProvider>{children}</WalletModalProvider></AdapterProvider></ConnectionProvider>;
}
