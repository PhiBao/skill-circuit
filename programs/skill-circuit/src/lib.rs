use anchor_lang::prelude::*;
use anchor_lang::solana_program::clock::Clock;
use anchor_spl::token::{Mint, Token, TokenAccount};
use ephemeral_rollups_sdk::anchor::{vrf, vrf_callback};

pub mod errors;
pub mod game;
pub mod instructions;
pub mod state;

use instructions::{config, course, cup, profile};
use state::{
    Config, Course, Cup, CupLeaderboard, PlayerProfile, CONFIG_SEED, COURSE_SEED, CUP_SEED,
    LEADERBOARD_SEED, PROFILE_SEED, VAULT_SEED,
};

use crate::errors::SkillCircuitError;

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

    pub fn create_cup(
        ctx: Context<CreateCup>,
        cup_nonce: u64,
        title_hash: [u8; 32],
        prize_total: u64,
        starts_at: i64,
        ends_at: i64,
        claim_deadline: i64,
        min_rating_points: u64,
    ) -> Result<()> {
        let cup_key = ctx.accounts.cup.key();
        cup::apply(
            &mut ctx.accounts.cup,
            &mut ctx.accounts.leaderboard,
            ctx.accounts.sponsor.key(),
            cup_key,
            cup_nonce,
            title_hash,
            prize_total,
            starts_at,
            ends_at,
            claim_deadline,
            min_rating_points,
            ctx.bumps.cup,
            ctx.bumps.leaderboard,
        )?;
        course::create(&mut ctx.accounts.course, cup_key, ctx.bumps.course);
        Ok(())
    }

    pub fn request_course_seed(ctx: Context<RequestCourseSeed>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.course.cup,
            ctx.accounts.cup.key(),
            SkillCircuitError::InvalidVrfCallback
        );

        let request_reference = course::request_reference(
            ctx.program_id,
            &ctx.accounts.course.key(),
            Clock::get()?.slot,
        );
        course::mark_requested(&mut ctx.accounts.course, request_reference)?;
        let ix = course::build_request_ix(
            ctx.accounts.payer.key(),
            ctx.accounts.oracle_queue.key(),
            ctx.accounts.cup.key(),
            ctx.accounts.course.key(),
            request_reference,
        );
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
        Ok(())
    }

    pub fn vrf_callback(
        ctx: Context<VrfCallback>,
        randomness: [u8; 32],
        cup: Pubkey,
        request_reference: Pubkey,
    ) -> Result<()> {
        course::apply_callback(
            &mut ctx.accounts.course,
            ctx.accounts.vrf_program_identity.key(),
            cup,
            request_reference,
            randomness,
            Clock::get()?.slot,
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

#[derive(Accounts)]
#[instruction(cup_nonce: u64)]
pub struct CreateCup<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(has_one = usdc_mint)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = sponsor,
        space = 8 + Cup::INIT_SPACE,
        seeds = [CUP_SEED, sponsor.key().as_ref(), &cup_nonce.to_le_bytes()],
        bump
    )]
    pub cup: Account<'info, Cup>,
    #[account(
        init,
        payer = sponsor,
        space = 8 + Course::INIT_SPACE,
        seeds = [COURSE_SEED, cup.key().as_ref()],
        bump
    )]
    pub course: Account<'info, Course>,
    #[account(
        init,
        payer = sponsor,
        space = 8 + CupLeaderboard::INIT_SPACE,
        seeds = [LEADERBOARD_SEED, cup.key().as_ref()],
        bump
    )]
    pub leaderboard: Account<'info, CupLeaderboard>,
    #[account(
        init,
        payer = sponsor,
        seeds = [VAULT_SEED, cup.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = cup
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[vrf]
#[derive(Accounts)]
pub struct RequestCourseSeed<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub config: Account<'info, Config>,
    pub cup: Account<'info, Cup>,
    #[account(
        mut,
        seeds = [COURSE_SEED, cup.key().as_ref()],
        bump,
        constraint = course.cup == cup.key() @ SkillCircuitError::InvalidVrfCallback
    )]
    pub course: Account<'info, Course>,
    /// CHECK: The base-layer oracle queue configured at initialization.
    #[account(mut, address = config.vrf_queue)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct VrfCallback<'info> {
    pub cup: Account<'info, Cup>,
    #[account(
        mut,
        seeds = [COURSE_SEED, cup.key().as_ref()],
        bump,
        constraint = course.cup == cup.key() @ SkillCircuitError::InvalidVrfCallback
    )]
    pub course: Account<'info, Course>,
}
