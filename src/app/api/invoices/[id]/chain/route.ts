import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase";
import { DEVNET_RPC } from "@/lib/config";
import { decodeInvoiceStatus, invoicePda, tokenMint } from "@/lib/solana";
import BigNumber from "bignumber.js";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: { id: string } }) {
  const body = await request.json().catch(() => null);
  if (typeof body?.signature !== "string") return NextResponse.json({ error: "Creation transaction signature is required." }, { status: 400 });
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { data: invoice, error } = await db.from("invoices").select("*").eq("id", context.params.id).maybeSingle();
  if (error || !invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  try {
    const connection = new Connection(DEVNET_RPC, "confirmed");
    const signature = await connection.getSignatureStatus(body.signature, { searchTransactionHistory: true });
    if (!signature.value || signature.value.err || !["confirmed", "finalized"].includes(signature.value.confirmationStatus || "")) return NextResponse.json({ error: "Invoice creation transaction is not confirmed." }, { status: 409 });
    const merchant = new PublicKey(invoice.merchant);
    const [expected] = invoicePda(merchant, invoice.id);
    if (expected.toBase58() !== invoice.onchain_invoice) return NextResponse.json({ error: "Stored invoice PDA does not match its merchant and ID." }, { status: 409 });
    const account = await connection.getAccountInfo(expected, "confirmed");
    if (!account || !account.owner.equals(new PublicKey(process.env.NEXT_PUBLIC_PROGRAM_ID || "HLxUrco8okHbh4S33fYVRa5XeMiobARkgWFDtaVQg6rF"))) return NextResponse.json({ error: "Invoice PDA is not present on the deployed SolInvoice program." }, { status: 409 });
    const decoded = decodeInvoiceStatus(account.data);
    const storedAmount = BigInt(new BigNumber(invoice.amount).multipliedBy(invoice.token === "USDC" ? 1e6 : 1e9).toFixed(0));
    const memoHash = createHash("sha256").update(invoice.memo).digest();
    if (decoded.status !== "Pending" || decoded.paidAt !== BigInt(0) || !decoded.payer.equals(PublicKey.default) || !new PublicKey(account.data.subarray(8, 40)).equals(merchant) || !new PublicKey(account.data.subarray(40, 72)).equals(tokenMint(invoice.token)) || account.data.readBigUInt64LE(72) !== storedAmount || !account.data.subarray(80, 112).equals(memoHash)) return NextResponse.json({ error: "On-chain invoice does not match the saved invoice details." }, { status: 409 });
    const { error: updateError } = await db.from("invoices").update({ create_signature: body.signature }).eq("id", invoice.id);
    if (updateError) return NextResponse.json({ error: "Confirmed on-chain, but Supabase could not save the creation signature." }, { status: 500 });
    return NextResponse.json({ confirmed: true });
  } catch { return NextResponse.json({ error: "Could not verify invoice creation on devnet." }, { status: 502 }); }
}
