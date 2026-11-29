# Swift Invoice

Swift Invoice is an AI-assisted invoice and payment-link app for **Solana devnet**. Describe an invoice in plain language, review the structured draft, and share a Solana Pay QR/link. The public invoice page verifies matching confirmed transfers on-chain before showing **Paid**. Okyeame (Akan for “the one who speaks for the chief”) can read the dashboard, reminders, and payment confirmations aloud.

**Deployment status:** the program code and generated program keypair/address are present in this repo, but devnet deployment is not complete yet. The program ID shown below will not work on-chain until the deployment script succeeds.

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without Supabase, invoices cannot be saved; without Anthropic, parse and AI summary/reminder actions show clear setup errors. Browser speech is used when ElevenLabs is not configured. All chain interactions target devnet.

## Architecture

- **Next.js 14 App Router + TypeScript + Tailwind** for the dashboard and public invoice page.
- **Wallet adapter** supports Phantom and Solflare. The connected wallet is the invoice merchant/recipient.
- **Server routes** validate input with Zod, call Anthropic and ElevenLabs without exposing keys, write invoice records with the Supabase service role, and reconcile program account state with devnet.
- **Supabase Postgres** stores invoices. RLS permits public reads only; application writes use the server-side service role key.
- **Solana Pay** transaction-request endpoint generates the QR callback URL. The configured devnet USDC mint is `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`; SOL is also supported.
- **Anchor program** (`programs/solinvoice`) stores invoice terms at a merchant-derived PDA and performs the SOL or SPL token transfer itself. The transaction-request QR and connected-wallet button both invoke `pay_invoice`.

## Setup

1. Create a Supabase project. Run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor; the script adds new columns to an existing invoices table too.
2. Copy `.env.example` to `.env.local`. Set the Supabase project URL, anon key, and service role key. The service role key is server-only; never prefix it with `NEXT_PUBLIC_` or commit it.
3. Add an Anthropic API key (and optionally a model name) for invoice parsing, summaries, and reminders.
4. Add an ElevenLabs API key and voice ID for Okyeame audio. The button falls back to browser `speechSynthesis` when the voice service is unavailable.
5. Install Phantom or Solflare, switch it to devnet, and fund it with devnet SOL for fees. For USDC invoices the merchant must also have an associated token account for the devnet USDC mint. Acquire test USDC separately; never use mainnet funds.
6. Optionally set `NEXT_PUBLIC_SOLANA_RPC` to another devnet RPC endpoint. The default is `https://api.devnet.solana.com`.

## How AI and Solana each do real work

Anthropic turns a sentence such as “Invoice Kofi 25 USDC for logo design, due Friday” into a strictly checked client, amount, token, memo, and calendar date. The editable form is always the source of truth: the merchant reviews it before save, and can fill it manually if AI is missing or uncertain. Anthropic also drafts factual one-line summaries and polite reminders from invoice records.

The Anchor program creates a PDA using `invoice`, merchant public key, and a 16-byte invoice ID. It stores the mint, token base-unit amount, SHA-256 memo hash, status, payer, paid timestamp, and bump. `pay_invoice` checks that the invoice is pending and the mint, amount, and recipient match, then transfers SOL through the System Program or SPL tokens through Token Program CPI and changes the PDA to Paid. `cancel_invoice` is merchant-only and pending-only. The program emits an `InvoicePaid` event. The QR points to `/api/pay/[id]`, a Solana Pay transaction-request endpoint that builds the same instruction for wallet scanners. The public page polls a server route, which reads and validates the PDA on devnet before syncing Supabase. The browser never decides that a payment succeeded.

## Anchor program: rebuild and deploy

Install Rust, Solana CLI, Anchor 0.30.1, and Yarn. Configure a funded devnet keypair with `solana config set --url devnet` and request devnet SOL for deployment fees. The program address in `Anchor.toml`, `NEXT_PUBLIC_PROGRAM_ID`, and `declare_id!` matches the generated program keypair's public address; it is not live until deployment succeeds.

```bash
anchor build
anchor test
anchor deploy --provider.cluster devnet
```

`npm run deploy:devnet` runs the Windows PowerShell deployment helper. A new program keypair produces a new program address. If rotated, update `Anchor.toml`, `declare_id!`, and `NEXT_PUBLIC_PROGRAM_ID`, then rebuild and redeploy. Never commit a deploy keypair.

## Okyeame voice (ElevenLabs)

Okyeame calls the server-only ElevenLabs text-to-speech endpoint using `eleven_multilingual_v2`. It can speak the dashboard summary, a payment reminder, and the confirmed-payment announcement. Audio responses are cached in browser memory for the current session. Because browsers require a user gesture before playback, tap the Okyeame button to begin. If ElevenLabs is not configured, the app uses the browser's built-in speech synthesis where available.

## Checks

```bash
npm run lint
npm run typecheck
npm run build
```

## Notes and limits

- This prototype is devnet-only. Never enter a mainnet RPC or send mainnet assets through the demo.
- Public invoice reads expose the invoice details and payment reference. Do not put confidential client information in memo fields.
- Supabase service-role writes are server-side, but merchant identity is not authenticated beyond the connected wallet address submitted by the browser. Add signed wallet challenges and authorization before multi-user production deployment.
- Relative due dates are resolved on the server using its current date and timezone.
- RPC availability and devnet token liquidity vary. USDC requires the merchant's token account to exist before invoice creation.

