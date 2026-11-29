import { NextResponse } from "next/server";
import { Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddress, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { getSupabaseAdmin } from "@/lib/supabase";
import { DEVNET_RPC, USDC_DEVNET_MINT } from "@/lib/config";
import { InvoiceInput } from "@/lib/schemas";
import { randomUUID } from "node:crypto";
import BigNumber from "bignumber.js";
import { invoicePda, tokenMint } from "@/lib/solana";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const merchant = new URL(request.url).searchParams.get("merchant");
  if (!merchant) return NextResponse.json({ error: "Merchant wallet is required." }, { status: 400 });
  try { new PublicKey(merchant); } catch { return NextResponse.json({ error: "Invalid merchant wallet." }, { status: 400 }); }
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Supabase is not configured. Add the environment variables and run supabase/schema.sql." }, { status: 503 });
  const { data, error } = await db.from("invoices").select("id,merchant,client,amount,token,memo,due_date,reference,status,signature,created_at").eq("merchant", merchant).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Could not load invoices." }, { status: 500 });
  return NextResponse.json({ invoices: data });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const fields = InvoiceInput.safeParse(body);
  if (!fields.success) return NextResponse.json({ error: "Check the client, amount, token, memo, and due date." }, { status: 400 });
  if (typeof body?.merchant !== "string") return NextResponse.json({ error: "Connect a merchant wallet first." }, { status: 400 });
  let merchant: PublicKey;
  try { merchant = new PublicKey(body.merchant); } catch { return NextResponse.json({ error: "Invalid merchant wallet address." }, { status: 400 }); }
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Supabase is not configured. Add the environment variables and run supabase/schema.sql." }, { status: 503 });
  if (fields.data.token === "USDC") {
    try {
      const tokenAccount = await getAssociatedTokenAddress(new PublicKey(USDC_DEVNET_MINT), merchant, false, TOKEN_PROGRAM_ID);
      const response = await fetch(DEVNET_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [tokenAccount.toBase58(), { encoding: "base64" }] }) });
      const result = await response.json();
      if (!result.result?.value) return NextResponse.json({ error: "This merchant wallet has no devnet USDC token account. Create one and get devnet USDC first, or choose SOL." }, { status: 422 });
    } catch { return NextResponse.json({ error: "Could not check the wallet's USDC account on devnet. Try again." }, { status: 502 }); }
  }
  const id = randomUUID();
  const invoiceId = Buffer.from(id.replaceAll("-", ""), "hex");
  const [invoiceAccount] = invoicePda(merchant, id);
  const reference = (await Keypair.generate()).publicKey.toBase58();
  const decimals = fields.data.token === "USDC" ? 6 : 9;
  const onChainAmount = new BigNumber(fields.data.amount).multipliedBy(10 ** decimals);
  if (!onChainAmount.isInteger() || onChainAmount.lte(0) || onChainAmount.gt("18446744073709551615")) return NextResponse.json({ error: `Amount must have at most ${decimals} decimal places for ${fields.data.token}.` }, { status: 400 });
  const row = { id, invoice_id: invoiceId.toString("hex"), onchain_invoice: invoiceAccount.toBase58(), client: fields.data.client, amount: fields.data.amount, token: fields.data.token, memo: fields.data.memo, due_date: fields.data.dueDate, merchant: merchant.toBase58(), reference, status: "pending" };
  const { data, error } = await db.from("invoices").insert(row).select("*").single();
  if (error) return NextResponse.json({ error: "Could not save invoice. Check the Supabase schema and server key." }, { status: 500 });
  return NextResponse.json({ invoice: data, invoiceId: invoiceId.toString("hex"), invoiceAccount: invoiceAccount.toBase58(), onChainAmount: onChainAmount.toFixed(0), mint: tokenMint(fields.data.token).toBase58() }, { status: 201 });
}
