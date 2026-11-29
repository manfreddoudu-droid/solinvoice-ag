"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

export function WalletControl() {
  const { publicKey } = useWallet();
  return <div className="wallet-wrap"><WalletMultiButton className="wallet-control"/><span>{publicKey ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)} · Devnet` : "Connect Phantom or Solflare"}</span></div>;
}
