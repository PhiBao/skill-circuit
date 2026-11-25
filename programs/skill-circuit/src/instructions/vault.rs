use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount};

use crate::state::{Cup, CUP_SEED, VAULT_SEED};

/// Transfer from a program-custodied cup vault using the Cup PDA as authority.
/// Shared by winner claims, sponsor cancellation refunds, and deadline reclaims
/// so the real SPL CPI path is exercised without a test-only program backdoor.
pub(crate) fn transfer<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    destination: &Account<'info, TokenAccount>,
    cup: &Account<'info, Cup>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }

    let vault_key = Pubkey::find_program_address(&[VAULT_SEED, cup.key().as_ref()], &crate::ID).0;
    require_keys_eq!(
        vault.key(),
        vault_key,
        crate::errors::SkillCircuitError::InvalidRunState
    );

    let nonce = cup.nonce.to_le_bytes();
    let bump = [cup.bump];
    let signer_seeds: &[&[u8]] = &[
        CUP_SEED,
        cup.sponsor.as_ref(),
        nonce.as_ref(),
        bump.as_ref(),
    ];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            token::Transfer {
                from: vault.to_account_info(),
                to: destination.to_account_info(),
                authority: cup.to_account_info(),
            },
            &[signer_seeds],
        ),
        amount,
    )
}
