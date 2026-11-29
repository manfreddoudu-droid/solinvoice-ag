import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { NATIVE_MINT, TOKEN_PROGRAM_ID, getAssociatedTokenAddress } from "@solana/spl-token";

export const PROGRAM_ID = new PublicKey(process.env.NEXT_PUBLIC_PROGRAM_ID || "HLxUrco8okHbh4S33fYVRa5XeMiobARkgWFDtaVQg6rF");
export const SOLANA_USDC_MINT = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const CREATE_DISCRIMINATOR = Buffer.from("9aaa1f8786649c92", "hex");
const PAY_DISCRIMINATOR = Buffer.from("68063eefc5ced0dc", "hex");
const CANCEL_DISCRIMINATOR = Buffer.from("589e3631351a5c44", "hex");

export function invoiceIdBytes(id: string): Uint8Array {
  const hex = id.replaceAll("-", "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error("Invoice ID is invalid.");
  return new Uint8Array(Buffer.from(hex, "hex"));
}
export function invoicePda(merchant: PublicKey, id: string): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("invoice"), merchant.toBuffer(), Buffer.from(invoiceIdBytes(id))], PROGRAM_ID);
}
export async function memoDigest(memo: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(memo)));
}
export function tokenMint(token: "USDC" | "SOL"): PublicKey { return token === "USDC" ? SOLANA_USDC_MINT : NATIVE_MINT; }
function u64le(value: bigint): Buffer { const out = Buffer.alloc(8); out.writeBigUInt64LE(value); return out; }

export async function createInvoiceInstruction(merchant: PublicKey, id: string, amount: bigint, memo: string, token: "USDC" | "SOL") {
  const [invoice] = invoicePda(merchant, id);
  const data = Buffer.concat([CREATE_DISCRIMINATOR, Buffer.from(invoiceIdBytes(id)), u64le(amount), Buffer.from(await memoDigest(memo))]);
  return { invoice, instruction: new TransactionInstruction({ programId: PROGRAM_ID, keys: [
    { pubkey: merchant, isSigner: true, isWritable: true }, { pubkey: tokenMint(token), isSigner: false, isWritable: false },
    { pubkey: invoice, isSigner: false, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ], data }) };
}
export async function payInvoiceInstruction(payer: PublicKey, merchant: PublicKey, id: string, amount: bigint, token: "USDC" | "SOL") {
  const [invoice] = invoicePda(merchant, id);
  const mint = tokenMint(token);
  const optionalSentinel = PROGRAM_ID;
  const payerAta = token === "USDC" ? await getAssociatedTokenAddress(mint, payer) : optionalSentinel;
  const merchantAta = token === "USDC" ? await getAssociatedTokenAddress(mint, merchant) : optionalSentinel;
  return new TransactionInstruction({ programId: PROGRAM_ID, keys: [
    { pubkey: payer, isSigner: true, isWritable: true }, { pubkey: merchant, isSigner: false, isWritable: true },
    { pubkey: invoice, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false },
    { pubkey: payerAta, isSigner: false, isWritable: true }, { pubkey: merchantAta, isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ], data: Buffer.concat([PAY_DISCRIMINATOR, u64le(amount)]) });
}
export function cancelInvoiceInstruction(merchant: PublicKey, id: string) {
  const [invoice] = invoicePda(merchant, id);
  return new TransactionInstruction({ programId: PROGRAM_ID, keys: [
    { pubkey: merchant, isSigner: true, isWritable: false }, { pubkey: invoice, isSigner: false, isWritable: true },
  ], data: CANCEL_DISCRIMINATOR });
}
export function decodeInvoiceStatus(data: Buffer): { status: "Pending" | "Paid" | "Cancelled"; payer: PublicKey; paidAt: bigint } {
  if (data.length < 154) throw new Error("Invalid invoice account data.");
  const tag = data[112];
  const status = tag === 0 ? "Pending" : tag === 1 ? "Paid" : tag === 2 ? "Cancelled" : null;
  if (!status) throw new Error("Unknown on-chain invoice status.");
  return { status, payer: new PublicKey(data.subarray(113, 145)), paidAt: data.readBigInt64LE(145) };
}
