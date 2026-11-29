import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { strict as assert } from "assert";
import { Solinvoice } from "../target/types/solinvoice";

describe("solinvoice", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Solinvoice as Program<Solinvoice>;
  const merchant = (provider.wallet as anchor.Wallet).payer;
  const mint = new PublicKey("So11111111111111111111111111111111111111112");

  async function create(idByte: number, amount = 100_000_000) {
    const id = new Uint8Array(16).fill(idByte);
    const [invoice] = PublicKey.findProgramAddressSync([Buffer.from("invoice"), merchant.publicKey.toBuffer(), Buffer.from(id)], program.programId);
    await program.methods.createInvoice(Array.from(id), new anchor.BN(amount), Array.from(new Uint8Array(32).fill(9)))
      .accounts({ merchant: merchant.publicKey, mint, invoice, systemProgram: SystemProgram.programId }).rpc();
    return invoice;
  }

  it("creates a pending invoice PDA", async () => {
    const invoice = await create(1);
    const account = await program.account.invoiceAccount.fetch(invoice);
    assert.equal(account.status.pending, true);
    assert.equal(account.amount.toNumber(), 100_000_000);
    assert.equal(account.merchant.toBase58(), merchant.publicKey.toBase58());
  });

  it("rejects a wrong amount, pays once, and rejects a second payment", async () => {
    const invoice = await create(2);
    const payer = Keypair.generate();
    const sig = await provider.connection.requestAirdrop(payer.publicKey, 2 * LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(sig, "confirmed");
    const accounts = { payer: payer.publicKey, merchant: merchant.publicKey, invoice, mint, tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId };
    await assert.rejects(program.methods.payInvoice(new anchor.BN(100_000_001)).accounts(accounts).signers([payer]).rpc());
    await program.methods.payInvoice(new anchor.BN(100_000_000)).accounts(accounts).signers([payer]).rpc();
    const paid = await program.account.invoiceAccount.fetch(invoice);
    assert.equal(paid.status.paid, true);
    assert.equal(paid.payer.toBase58(), payer.publicKey.toBase58());
    await assert.rejects(program.methods.payInvoice(new anchor.BN(100_000_000)).accounts(accounts).signers([payer]).rpc());
  });

  it("allows the merchant to cancel a pending invoice", async () => {
    const invoice = await create(3);
    await program.methods.cancelInvoice().accounts({ merchant: merchant.publicKey, invoice }).rpc();
    const account = await program.account.invoiceAccount.fetch(invoice);
    assert.equal(account.status.cancelled, true);
  });
});
