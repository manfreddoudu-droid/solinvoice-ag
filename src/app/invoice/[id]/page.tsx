"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import Image from "next/image";
import { useWallet, useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import QRCode from "qrcode";
import { WalletControl } from "@/components/WalletControl";
import { OkyeameButton } from "@/components/OkyeameButton";
import { invoicePda, PROGRAM_ID } from "@/lib/solana";

type Invoice = { id: string; merchant: string; client: string; amount: number; token: "USDC" | "SOL"; memo: string; due_date: string | null; reference: string; onchain_invoice?: string; status: string; signature: string | null; created_at: string };
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const { publicKey, sendTransaction } = useWallet(); const { connection } = useConnection();
  const [invoice, setInvoice] = useState<Invoice | null>(null); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [paidSignature, setPaidSignature] = useState(""); const [toast, setToast] = useState("");
  useEffect(() => { let active = true; fetch(`/api/invoices/${id}`).then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Invoice not found."); if (active) { setInvoice(data.invoice); if (data.invoice.signature) setPaidSignature(data.invoice.signature); } }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load invoice."); }); return () => { active = false; }; }, [id]);
  const shouldVerify = Boolean(invoice && invoice.status !== "paid");
  useEffect(() => { if (!shouldVerify) return; let alive = true; const check = async () => { try { const response = await fetch(`/api/invoices/${id}/verify`, { method: "POST" }); const data = await response.json(); if (!alive) return; if (data.paid) { setPaidSignature(data.signature); setInvoice((old) => old ? { ...old, status: "paid", signature: data.signature } : old); } } catch {} }; void check(); const interval = setInterval(check, 3000); return () => { alive = false; clearInterval(interval); }; }, [id, shouldVerify]);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/api/pay/${id}`;
  const [qrUrl, setQrUrl] = useState("");
  useEffect(() => {
    if (!invoice) { setQrUrl(""); return; }
    let alive = true;
    void QRCode.toDataURL(url, { width: 250, margin: 1 }).then(setQrUrl).catch(() => { if (alive) setError("Could not generate the payment QR. You can still use the payment link."); });
    return () => { alive = false; };
  }, [invoice, url]);
  async function pay() {
    if (!invoice || !publicKey) { setToast("Connect a wallet first, or scan the QR with a devnet wallet."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/pay/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: publicKey.toBase58() }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not build payment transaction.");
      const transaction = Transaction.from(Buffer.from(data.transaction, "base64"));
      const signature = await sendTransaction(transaction, connection); await connection.confirmTransaction(signature, "confirmed"); setToast("Transaction sent. Waiting for on-chain verification…");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Wallet payment failed. Check your network and balance."); }
    finally { setBusy(false); }
  }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setToast("Copied to clipboard."); } catch { setToast(text); } }
  const announced = invoice ? `Payment received. ${invoice.client} has paid ${invoice.amount} ${invoice.token} for ${invoice.memo}.` : "Payment received.";
  const invoiceAddress = invoice ? invoice.onchain_invoice || invoicePda(new PublicKey(invoice.merchant), invoice.id)[0].toBase58() : "";
  return <main className="public-wrap"><header className="public-head"><Link className="brand" href="/"><Image className="brand-logo" src="/swift-invoice-logo.svg" alt="" width={42} height={42} priority/><span>Swift Invoice<small>Devnet payment request</small></span></Link><WalletControl/></header>
    {error && <div className="error-banner">{error}</div>}{!invoice && !error && <div className="loading-state">Loading invoice…</div>}{invoice && <section className="public-card"><div className="eyebrow">INVOICE PAYMENT</div><div className="pay-amount">{Number(invoice.amount).toLocaleString()} <span className="pay-token">{invoice.token}</span></div><h1>{invoice.client}</h1><p className="sub">Pay securely on Solana devnet.</p>{invoice.status === "paid" ? <div className="paid-card"><div className="paid-title">Payment received</div><div>On-chain payment verified for {invoice.client}. Thank you.</div>{paidSignature && <div style={{ marginTop: 11 }}><a className="explorer" href={`https://explorer.solana.com/tx/${paidSignature}?cluster=devnet`} target="_blank" rel="noreferrer">View transaction on Solana Explorer ↗</a></div>}<div style={{ marginTop: 13 }}><OkyeameButton text={announced} label="Okyeame announcement"/></div><div className="detail-list"><div className="detail-row"><span>Program</span><a className="explorer" href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">{PROGRAM_ID.toBase58().slice(0, 8)}…</a></div><div className="detail-row"><span>On-chain invoice</span><a className="explorer" href={`https://explorer.solana.com/address/${invoiceAddress}?cluster=devnet`} target="_blank" rel="noreferrer">{invoiceAddress.slice(0, 8)}…</a></div></div></div> : <><div className="qr-wrap">{qrUrl ? <Image src={qrUrl} alt="Solana Pay transaction request QR code for this invoice" width={200} height={200} unoptimized/> : <span style={{ color: "#555" }}>Preparing QR…</span>}</div><div className="waiting-card"><span className="loading-orb"/>Waiting for the SolInvoice program to confirm payment on devnet.</div><div className="detail-list"><div className="detail-row"><span>For</span><b>{invoice.memo}</b></div><div className="detail-row"><span>Due date</span><b>{invoice.due_date || "No due date"}</b></div><div className="detail-row"><span>Network</span><b>Solana devnet</b></div><div className="detail-row"><span>Program</span><a className="explorer" href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">{PROGRAM_ID.toBase58().slice(0, 8)}…</a></div><div className="detail-row"><span>On-chain invoice</span><a className="explorer" href={`https://explorer.solana.com/address/${invoiceAddress}?cluster=devnet`} target="_blank" rel="noreferrer">{invoiceAddress.slice(0, 8)}…</a></div></div><div className="pay-actions"><button className="primary-button" onClick={() => void pay()} disabled={busy}>{busy ? "Waiting for wallet…" : "Pay with connected wallet"}</button><button className="secondary-button" onClick={() => void copy(`${typeof window === "undefined" ? "" : window.location.origin}/invoice/${id}`)}>Copy payment link</button></div></>}</section>}
    <div className="metric-foot" style={{ textAlign: "center", marginTop: 17 }}>SolInvoice uses devnet tokens only. Do not send mainnet assets.</div>{toast && <button className="toast" onClick={() => setToast("")}>{toast}　×</button>}
  </main>;
}
