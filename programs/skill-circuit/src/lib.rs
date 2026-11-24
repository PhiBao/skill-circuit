use anchor_lang::prelude::*;

pub mod game;
pub mod errors;
pub mod instructions;
pub mod state;

use instructions::{config, profile};
use state::{Config, PlayerProfile, CONFIG_SEED, PROFILE_SEED};

declare_id!("5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA");

#[program]
pub mod skill_circuit {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        usdc_mint: Pubkey,
        vrf_queue: Pubkey,
        er_validator: Pubkey,
    ) -> Result<()> {
        config::apply(
            &mut ctx.accounts.config,
            ctx.accounts.authority.key(),
            usdc_mint,
            vrf_queue,
            er_validator,
            ctx.bumps.config,
        )
    }

    pub fn create_profile(ctx: Context<CreateProfile>) -> Result<()> {
        profile::apply(
            &mut ctx.accounts.profile,
            ctx.accounts.wallet.key(),
            ctx.bumps.profile,
        )
    }
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateProfile<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        init,
        payer = wallet,
        space = 8 + PlayerProfile::INIT_SPACE,
        seeds = [PROFILE_SEED, wallet.key().as_ref()],
        bump
    )]
    pub profile: Account<'info, PlayerProfile>,
    pub system_program: Program<'info, System>,
}
