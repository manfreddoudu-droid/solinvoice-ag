"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useConnection } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { WalletControl } from "@/components/WalletControl";
import { OkyeameButton } from "@/components/OkyeameButton";
import { createInvoiceInstruction } from "@/lib/solana";
import BigNumber from "bignumber.js";

type Invoice = { id: string; merchant: string; client: string; amount: number; token: "USDC" | "SOL"; memo: string; due_date: string | null; reference: string; status: string; signature: string | null; created_at: string };
type Fields = { client: string; amount: string; token: "USDC" | "SOL"; memo: string; dueDate: string };
const emptyFields: Fields = { client: "", amount: "", token: "USDC", memo: "", dueDate: "" };

function displayDate(date?: string | null) { return date ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)) : "No due date"; }

export default function Dashboard() {
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const wallet = publicKey?.toBase58() || "";
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState("Connect your wallet to see your Solana invoices and outstanding revenue.");
  const [summaryError, setSummaryError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(false);
  const [input, setInput] = useState("");
  const [fields, setFields] = useState(emptyFields);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [reminder, setReminder] = useState<{ invoice: Invoice; text: string } | null>(null);
  const [reminding, setReminding] = useState(false);

  const loadInvoices = useCallback(async () => {
    if (!wallet) { setInvoices([]); setSummary("Connect your wallet to see your Solana invoices and outstanding revenue."); return; }
    setLoading(true); setLoadError("");
    try {
      const response = await fetch(`/api/invoices?merchant=${encodeURIComponent(wallet)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load invoices.");
      const items: Invoice[] = data.invoices || []; setInvoices(items);
      const open = items.filter((invoice) => invoice.status !== "paid");
      const total = open.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
      const fallback = `${open.length} open invoice${open.length === 1 ? "" : "s"} totaling ${total.toLocaleString()} ${open.some((invoice) => invoice.token === "USDC") ? "across USDC and SOL" : "SOL"}.`;
      setSummary(fallback);
      try {
        const response = await fetch("/api/summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invoices: open }) });
        const data = await response.json(); if (response.ok && data.summary) setSummary(data.summary); else if (data.error) setSummaryError(data.error);
      } catch { setSummaryError("AI summary unavailable; showing invoice totals."); }
    } catch (reason) { setLoadError(reason instanceof Error ? reason.message : "Could not load invoices."); }
    finally { setLoading(false); }
  }, [wallet]);
  useEffect(() => { void loadInvoices(); }, [loadInvoices]);

  const totals = useMemo(() => ({ paid: invoices.filter((item) => item.status === "paid").length, pending: invoices.filter((item) => item.status === "pending").length, overdue: invoices.filter((item) => item.status === "overdue").length }), [invoices]);
  function update<K extends keyof Fields>(key: K, value: Fields[K]) { setFields((old) => ({ ...old, [key]: value })); }
  async function parseInvoice() {
    setParsing(true); setError("");
    try { const response = await fetch("/api/parse-invoice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: input }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Couldn't parse the invoice."); setFields({ client: data.client, amount: String(data.amount), token: data.token, memo: data.memo, dueDate: data.dueDate || "" }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "AI parsing failed. Fill out the fields below."); }
    finally { setParsing(false); }
  }
  async function createInvoice(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!wallet) { setError("Connect Phantom or Solflare before creating an invoice."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/invoices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ merchant: wallet, ...fields, amount: Number(fields.amount), dueDate: fields.dueDate || null }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not create invoice.");
      if (!publicKey) throw new Error("Connect the merchant wallet before creating the on-chain invoice.");
      const decimals = fields.token === "USDC" ? 6 : 9;
      const amount = BigInt(new BigNumber(fields.amount).multipliedBy(10 ** decimals).toFixed(0));
      const { instruction } = await createInvoiceInstruction(publicKey, data.invoice.id, amount, fields.memo, fields.token);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const signature = await sendTransaction(new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(instruction), connection);
      await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
      const persisted = await fetch(`/api/invoices/${data.invoice.id}/chain`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signature }) });
      const persistedData = await persisted.json(); if (!persisted.ok) throw new Error(persistedData.error || "Invoice created on-chain, but its record could not be finalized.");
      setModal(false); setFields(emptyFields); setInput(""); setToast("On-chain invoice created. Its payment page is ready."); await loadInvoices();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create invoice."); }
    finally { setSaving(false); }
  }
  async function createReminder(invoice: Invoice) {
    setReminding(true); setError("");
    try { const response = await fetch(`/api/invoices/${invoice.id}/reminder`, { method: "POST" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not draft reminder."); setReminder({ invoice, text: data.reminder }); }
    catch (reason) { setToast(reason instanceof Error ? reason.message : "Reminder draft failed."); }
    finally { setReminding(false); }
  }
  async function copy(text: string) { try { await navigator.clipboard.writeText(text); setToast("Copied to clipboard."); } catch { setToast(text); } }

  return <main className="app-shell"><header className="topbar"><Link className="brand" href="/"><Image className="brand-logo" src="/swift-invoice-logo.svg" alt="" width={42} height={42} priority/><span>Swift Invoice<small>AI invoices on Solana devnet</small></span></Link><WalletControl/></header>
    <h1 className="page-title">Your invoices</h1><p className="page-subtitle">Collect with confidence. Keep your independent work moving.</p>
    {loadError && <div className="error-banner">{loadError}</div>}
    <section className="summary-card"><div><div className="eyebrow">OKYEAME · YOUR BUSINESS BRIEFING</div><p>{summary}</p>{summaryError && <div className="metric-foot">{summaryError}</div>}</div><div className="summary-actions"><OkyeameButton text={summary} label="Read aloud"/><button className="primary-button" onClick={() => { setModal(true); setError(""); }}>＋ &nbsp;Create invoice</button></div></section>
    <section className="metric-grid"><article className="metric"><div className="metric-label">PAID INVOICES</div><div className="metric-value">{totals.paid}<small> total</small></div><div className="metric-foot">Verified on Solana devnet</div></article><article className="metric"><div className="metric-label">AWAITING PAYMENT</div><div className="metric-value">{totals.pending}<small> pending</small></div><div className="metric-foot">{totals.overdue} overdue</div></article><article className="metric"><div className="metric-label">OPEN INVOICES</div><div className="metric-value">{invoices.filter((i) => i.status !== "paid").length}<small> to collect</small></div><div className="metric-foot">{invoices.length} invoices in this wallet</div></article></section>
    <div className="section-heading"><h2>Recent invoices <span className="invoice-count">{invoices.length}</span></h2><button className="secondary-button" onClick={() => void loadInvoices()} disabled={loading}>{loading ? "Refreshing…" : "↻ Refresh"}</button></div>
    {loading && invoices.length === 0 ? <div className="loading-state">Loading invoices…</div> : !wallet ? <div className="empty-state">Connect a devnet wallet to load your invoices. Your wallet is the receiving address.</div> : invoices.length === 0 ? <div className="empty-state">No invoices yet. Create one to get a Solana Pay link and QR code.</div> : <section className="invoice-list">{invoices.map((invoice) => <article className="invoice-card" key={invoice.id}><div><div className="invoice-client">{invoice.client}</div><div className="invoice-memo">{invoice.memo}</div></div><div><div className="invoice-amount">{Number(invoice.amount).toLocaleString()} {invoice.token}</div><div className="invoice-date">Due {displayDate(invoice.due_date)}</div></div><span className={`status status-${invoice.status}`}>{invoice.status}</span><div className="invoice-actions"><Link className="quiet-button" href={`/invoice/${invoice.id}`}>Open link</Link>{invoice.status !== "paid" && <button className="quiet-button" onClick={() => void createReminder(invoice)} disabled={reminding}>Reminder</button>}</div></article>)}</section>}
    <div className="metric-foot" style={{ marginTop: 23 }}>Devnet only · Payment status is checked on-chain by the server.</div>
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModal(false); }}><section className="modal"><button className="modal-close" onClick={() => setModal(false)} aria-label="Close">×</button><h2>Create an invoice</h2><p>Describe the work in plain language. AI can fill in a draft; review every field before saving.</p><label className="field field-full">Describe the invoice<textarea placeholder="Invoice Kofi 25 USDC for logo design, due Friday" value={input} onChange={(event) => setInput(event.target.value)}/></label><div className="form-row"><span className="parse-help">AI parsing is optional. If unavailable, fill out the fields manually.</span><button className="secondary-button" onClick={() => void parseInvoice()} disabled={parsing || !input.trim()}>{parsing ? "Parsing…" : "Parse with AI"}</button></div>{error && <div className="error-banner">{error}</div>}<form onSubmit={createInvoice}><div className="preview-box"><div className="preview-heading">REVIEW YOUR INVOICE</div><div className="form-grid"><label className="field">Client<input required maxLength={120} value={fields.client} onChange={(event) => update("client", event.target.value)} placeholder="Kofi"/></label><label className="field">Amount<input required type="number" min="0.000001" step="any" value={fields.amount} onChange={(event) => update("amount", event.target.value)} placeholder="25"/></label><label className="field">Token<select value={fields.token} onChange={(event) => update("token", event.target.value as Fields["token"])}><option value="USDC">USDC · devnet</option><option value="SOL">SOL</option></select></label><label className="field">Due date<input type="date" value={fields.dueDate} onChange={(event) => update("dueDate", event.target.value)}/></label><label className="field field-full">Memo / work description<input required maxLength={240} value={fields.memo} onChange={(event) => update("memo", event.target.value)} placeholder="Logo design"/></label></div></div><div className="form-footer"><button type="button" className="secondary-button" onClick={() => setModal(false)} disabled={saving}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save invoice"}</button></div></form></section></div>}
    {reminder && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReminder(null); }}><section className="modal"><button className="modal-close" onClick={() => setReminder(null)} aria-label="Close">×</button><h2>Payment reminder</h2><p>Draft for {reminder.invoice.client} · {reminder.invoice.amount} {reminder.invoice.token}</p><div className="modal-text">{reminder.text}</div><div className="form-footer"><OkyeameButton compact text={reminder.text} label="Read aloud"/><button className="primary-button" onClick={() => void copy(reminder.text)}>Copy reminder</button></div></section></div>}
    {toast && <button className="toast" onClick={() => setToast("")}>{toast}　×</button>}
  </main>;
}
