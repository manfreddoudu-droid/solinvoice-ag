import { NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddress } from "@solana/spl-token";
import BigNumber from "bignumber.js";
import { getSupabaseAdmin } from "@/lib/supabase";
import { DEVNET_RPC } from "@/lib/config";
import { invoicePda, payInvoiceInstruction, tokenMint } from "@/lib/solana";

export const runtime = "nodejs";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export async function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }
export async function GET(_request: Request, context: { params: { id: string } }) {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Payment request unavailable." }, { status: 503, headers: cors });
  const { data } = await db.from("invoices").select("id,status").eq("id", context.params.id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Invoice not found." }, { status: 404, headers: cors });
  return NextResponse.json({ label: "Swift Invoice", icon: new URL("/swift-invoice-logo.svg", _request.url).toString() }, { headers: cors });
}

export async function POST(request: Request, context: { params: { id: string } }) {
  const body = await request.json().catch(() => null);
  let payer: PublicKey;
  try { payer = new PublicKey(body?.account); } catch { return NextResponse.json({ error: "A valid payer account is required." }, { status: 400, headers: cors }); }
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Payment request unavailable." }, { status: 503, headers: cors });
  const { data: invoice, error } = await db.from("invoices").select("*").eq("id", context.params.id).maybeSingle();
  if (error || !invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404, headers: cors });
  if (invoice.status !== "pending") return NextResponse.json({ error: "This invoice is not awaiting payment." }, { status: 409, headers: cors });
  if (!invoice.create_signature) return NextResponse.json({ error: "Invoice is not yet created on-chain." }, { status: 409, headers: cors });
  const merchant = new PublicKey(invoice.merchant);
  const [invoiceAccount] = invoicePda(merchant, invoice.id);
  if (invoiceAccount.toBase58() !== invoice.onchain_invoice) return NextResponse.json({ error: "Invoice PDA is invalid." }, { status: 409, headers: cors });
  const mint = tokenMint(invoice.token);
  if (invoice.token === "USDC") {
    const payerAta = await getAssociatedTokenAddress(mint, payer);
    const merchantAta = await getAssociatedTokenAddress(mint, merchant);
    const connection = new Connection(DEVNET_RPC, "confirmed");
    const infos = await connection.getMultipleAccountsInfo([payerAta, merchantAta]);
    if (!infos[0]) return NextResponse.json({ error: "Your wallet has no devnet USDC token account." }, { status: 422, headers: cors });
    if (!infos[1]) return NextResponse.json({ error: "Merchant USDC token account is unavailable." }, { status: 422, headers: cors });
  }
  const decimals = invoice.token === "USDC" ? 6 : 9;
  const amount = BigInt(new BigNumber(invoice.amount).multipliedBy(10 ** decimals).toFixed(0));
  const instruction = await payInvoiceInstruction(payer, merchant, invoice.id, amount, invoice.token);
  const connection = new Connection(DEVNET_RPC, "confirmed");
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(instruction);
  return NextResponse.json({ transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), message: `Pay ${invoice.amount} ${invoice.token} to ${invoice.client}` }, { headers: cors });
}
