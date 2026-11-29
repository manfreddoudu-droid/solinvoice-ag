import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import BigNumber from "bignumber.js";
import { getSupabaseAdmin } from "@/lib/supabase";
import { DEVNET_RPC } from "@/lib/config";
import { decodeInvoiceStatus, invoicePda, PROGRAM_ID, tokenMint } from "@/lib/solana";

export const runtime = "nodejs";
export async function POST(_request: Request, context: { params: { id: string } }) {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Payment verification is unavailable until Supabase is configured." }, { status: 503 });
  const { data: invoice, error } = await db.from("invoices").select("*").eq("id", context.params.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load invoice." }, { status: 500 });
  if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  if (invoice.status === "paid" && invoice.signature) return NextResponse.json({ paid: true, signature: invoice.signature });
  if (!invoice.create_signature || !invoice.onchain_invoice) return NextResponse.json({ paid: false, ready: false });
  try {
    const connection = new Connection(DEVNET_RPC, "confirmed");
    const merchant = new PublicKey(invoice.merchant);
    const [derivedPda] = invoicePda(merchant, invoice.id);
    if (derivedPda.toBase58() !== invoice.onchain_invoice) return NextResponse.json({ error: "Saved invoice PDA does not match the merchant and ID." }, { status: 409 });
    const account = await connection.getAccountInfo(derivedPda, "confirmed");
    if (!account || !account.owner.equals(PROGRAM_ID)) return NextResponse.json({ error: "Invoice account is not deployed on the configured program." }, { status: 409 });
    const decoded = decodeInvoiceStatus(account.data);
    const expectedAmount = BigInt(new BigNumber(invoice.amount).multipliedBy(invoice.token === "USDC" ? 1e6 : 1e9).toFixed(0));
    const expectedMemoHash = createHash("sha256").update(invoice.memo).digest();
    if (!new PublicKey(account.data.subarray(8, 40)).equals(merchant)
      || !new PublicKey(account.data.subarray(40, 72)).equals(tokenMint(invoice.token))
      || account.data.readBigUInt64LE(72) !== expectedAmount
      || !account.data.subarray(80, 112).equals(expectedMemoHash)) {
      return NextResponse.json({ error: "On-chain invoice does not match the saved merchant, amount, token, and memo." }, { status: 409 });
    }
    if (decoded.status !== "Paid") return NextResponse.json({ paid: false });
    const signatures = await connection.getSignaturesForAddress(derivedPda, { limit: 10 }, "confirmed");
    const paidTx = signatures.find((entry) => entry.signature !== invoice.create_signature && !entry.err);
    if (!paidTx) return NextResponse.json({ paid: false });
    const { error: updateError } = await db.from("invoices").update({ status: "paid", signature: paidTx.signature }).eq("id", invoice.id);
    if (updateError) return NextResponse.json({ error: "On-chain payment found, but Supabase could not update the invoice. Retry." }, { status: 500 });
    return NextResponse.json({ paid: true, signature: paidTx.signature, payer: decoded.payer.toBase58(), paidAt: decoded.paidAt.toString() });
  } catch {
    return NextResponse.json({ error: "Could not read this invoice account on devnet. Try again." }, { status: 502 });
  }
}
