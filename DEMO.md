# 2-minute demo script

This demo expects Supabase, Anthropic, ElevenLabs, and a devnet wallet to be configured first. The merchant wallet needs devnet USDC and an associated USDC token account for USDC invoices.

1. Connect Phantom or Solflare on devnet. Show the dashboard and the AI briefing. Tap **Read aloud** to hear Okyeame.
2. Select **Create invoice** and type: “Invoice Kofi 25 USDC for logo design, due Friday.” Select **Parse with AI**. Review the client, amount, token, memo, and date, then save.
3. Open the invoice link. Show its Solana Pay QR and copyable URL. Scan with a separate devnet wallet funded with test USDC, or connect a payer wallet and press **Pay with connected wallet**.
4. After confirming the devnet transaction, watch the invoice page poll the server and switch to the green **Payment received** state. Open the Explorer transaction link and press the Okyeame announcement button.
5. Return to the dashboard. Show the updated paid totals and invoice status. On another pending invoice, open **Reminder**, read the AI draft aloud, and copy it.

No payment is fabricated: the paid state is only written after the server validates a matching confirmed transfer.
