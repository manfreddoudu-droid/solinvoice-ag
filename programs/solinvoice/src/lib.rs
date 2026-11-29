use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer as SolTransfer};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer as SplTransfer};

// Replace this with the program keypair's public key before building/deploying.
declare_id!("HLxUrco8okHbh4S33fYVRa5XeMiobARkgWFDtaVQg6rF");

#[program]
pub mod solinvoice {
    use super::*;

    pub fn create_invoice(
        ctx: Context<CreateInvoice>,
        invoice_id: [u8; 16],
        amount: u64,
        memo_hash: [u8; 32],
    ) -> Result<()> {
        let _ = invoice_id;
        require!(amount > 0, InvoiceError::InvalidAmount);
        let mint_key = ctx.accounts.mint.key();
        require!(
            mint_key == anchor_spl::token::spl_token::native_mint::id()
                || mint_key == pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
            InvoiceError::UnsupportedMint
        );
        let invoice = &mut ctx.accounts.invoice;
        invoice.merchant = ctx.accounts.merchant.key();
        invoice.mint = ctx.accounts.mint.key();
        invoice.amount = amount;
        invoice.memo_hash = memo_hash;
        invoice.status = InvoiceStatus::Pending;
        invoice.payer = Pubkey::default();
        invoice.paid_at = 0;
        invoice.bump = ctx.bumps.invoice;
        Ok(())
    }

    pub fn pay_invoice(ctx: Context<PayInvoice>, expected_amount: u64) -> Result<()> {
        let invoice = &ctx.accounts.invoice;
        require!(invoice.status == InvoiceStatus::Pending, InvoiceError::NotPending);
        require_keys_eq!(invoice.mint, ctx.accounts.mint.key(), InvoiceError::WrongMint);
        require!(invoice.amount > 0, InvoiceError::InvalidAmount);
        require!(expected_amount == invoice.amount, InvoiceError::WrongAmount);

        if invoice.mint == anchor_spl::token::spl_token::native_mint::id() {
            let cpi_accounts = SolTransfer {
                from: ctx.accounts.payer.to_account_info(),
                to: ctx.accounts.merchant.to_account_info(),
            };
            system_program::transfer(
                CpiContext::new(ctx.accounts.system_program.to_account_info(), cpi_accounts),
                invoice.amount,
            )?;
        } else {
            let payer_token = ctx.accounts.payer_token.as_ref().ok_or(InvoiceError::MissingTokenAccount)?;
            let merchant_token = ctx.accounts.merchant_token.as_ref().ok_or(InvoiceError::MissingTokenAccount)?;
            require_keys_eq!(payer_token.owner, ctx.accounts.payer.key(), InvoiceError::WrongTokenOwner);
            require_keys_eq!(payer_token.mint, ctx.accounts.mint.key(), InvoiceError::WrongMint);
            require_keys_eq!(merchant_token.owner, ctx.accounts.merchant.key(), InvoiceError::WrongRecipient);
            require_keys_eq!(merchant_token.mint, ctx.accounts.mint.key(), InvoiceError::WrongMint);
            require!(payer_token.amount >= invoice.amount, InvoiceError::InsufficientFunds);
            let cpi_accounts = SplTransfer {
                from: payer_token.to_account_info(),
                to: merchant_token.to_account_info(),
                authority: ctx.accounts.payer.to_account_info(),
            };
            token::transfer(
                CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts),
                invoice.amount,
            )?;
        }

        let invoice = &mut ctx.accounts.invoice;
        invoice.status = InvoiceStatus::Paid;
        invoice.payer = ctx.accounts.payer.key();
        invoice.paid_at = Clock::get()?.unix_timestamp;
        emit!(InvoicePaid {
            invoice: invoice.key(),
            merchant: invoice.merchant,
            payer: invoice.payer,
            mint: invoice.mint,
            amount: invoice.amount,
            paid_at: invoice.paid_at,
        });
        Ok(())
    }

    pub fn cancel_invoice(ctx: Context<CancelInvoice>) -> Result<()> {
        require!(ctx.accounts.invoice.status == InvoiceStatus::Pending, InvoiceError::NotPending);
        ctx.accounts.invoice.status = InvoiceStatus::Cancelled;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(invoice_id: [u8; 16])]
pub struct CreateInvoice<'info> {
    #[account(mut)]
    pub merchant: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = merchant,
        space = 8 + InvoiceAccount::INIT_SPACE,
        seeds = [b"invoice", merchant.key().as_ref(), invoice_id.as_ref()],
        bump
    )]
    pub invoice: Account<'info, InvoiceAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PayInvoice<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: Destination is constrained to the merchant stored in the PDA.
    #[account(mut, address = invoice.merchant)]
    pub merchant: UncheckedAccount<'info>,
    #[account(mut, has_one = merchant)]
    pub invoice: Account<'info, InvoiceAccount>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub payer_token: Option<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub merchant_token: Option<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelInvoice<'info> {
    pub merchant: Signer<'info>,
    #[account(mut, has_one = merchant)]
    pub invoice: Account<'info, InvoiceAccount>,
}

#[account]
#[derive(InitSpace)]
pub struct InvoiceAccount {
    pub merchant: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub memo_hash: [u8; 32],
    pub status: InvoiceStatus,
    pub payer: Pubkey,
    pub paid_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum InvoiceStatus { Pending, Paid, Cancelled }

#[event]
pub struct InvoicePaid {
    pub invoice: Pubkey,
    pub merchant: Pubkey,
    pub payer: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub paid_at: i64,
}

#[error_code]
pub enum InvoiceError {
    #[msg("Invoice amount must be greater than zero.")] InvalidAmount,
    #[msg("Invoice is not pending.")] NotPending,
    #[msg("Provided payment amount differs from the stored invoice amount.")] WrongAmount,
    #[msg("The payment mint does not match the invoice.")] WrongMint,
    #[msg("Token account owner does not match the signer.")] WrongTokenOwner,
    #[msg("Merchant token account is not the invoice recipient.")] WrongRecipient,
    #[msg("Payer token account has insufficient funds.")] InsufficientFunds,
    #[msg("Token accounts are required for SPL token payments.")] MissingTokenAccount,
    #[msg("Only the configured devnet USDC mint and native SOL are supported.")] UnsupportedMint,
}
