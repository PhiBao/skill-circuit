use anchor_lang::prelude::*;
use anchor_lang::solana_program::clock::Clock;
use anchor_spl::token::{self, Mint, Token, TokenAccount};
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral, vrf, vrf_callback};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::MagicIntentBundleBuilder;
use session_keys::SessionToken;

pub mod errors;
pub mod game;
pub mod instructions;
pub mod state;

use instructions::{claim, config, course, cup, profile, run, settle, vault};
use state::{
    Config, Course, Cup, CupLeaderboard, PlayerCupEntry, PlayerProfile, Run, CONFIG_SEED,
    COURSE_SEED, CUP_SEED, ENTRY_SEED, LEADERBOARD_SEED, PROFILE_SEED, RUN_SEED, VAULT_SEED,
};

use crate::errors::SkillCircuitError;

declare_id!("5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA");

#[ephemeral]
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

    pub fn start_run(ctx: Context<StartRun>, attempt: u8) -> Result<()> {
        run::validate_session(
            &ctx.accounts.session_token,
            &ctx.accounts.session_signer,
            ctx.accounts.wallet.key(),
        )?;
        run::start(
            &mut ctx.accounts.entry,
            &mut ctx.accounts.run,
            &ctx.accounts.profile,
            &ctx.accounts.cup,
            &ctx.accounts.course,
            ctx.accounts.wallet.key(),
            ctx.accounts.cup.key(),
            attempt,
            ctx.accounts.session_signer.key(),
            ctx.accounts.session_token.key(),
            Clock::get()?.unix_timestamp,
            Clock::get()?.slot,
            ctx.bumps.entry,
            ctx.bumps.run,
        )
    }

    pub fn delegate_run(ctx: Context<DelegateRun>, attempt: u8) -> Result<()> {
        require_keys_eq!(
            *ctx.accounts.run.owner,
            crate::ID,
            SkillCircuitError::InvalidRunState
        );
        let mut run_account = {
            let data = ctx.accounts.run.try_borrow_data()?;
            require!(
                data.len() >= 8 + Run::INIT_SPACE && &data[..8] == Run::DISCRIMINATOR,
                SkillCircuitError::InvalidRunState
            );
            Run::deserialize(&mut &data[8..])?
        };
        require_keys_eq!(
            run_account.cup,
            ctx.accounts.cup.key(),
            SkillCircuitError::InvalidRunState
        );
        require_keys_eq!(
            run_account.player,
            ctx.accounts.player.key(),
            SkillCircuitError::InvalidRunState
        );
        require!(
            run_account.attempt == attempt,
            SkillCircuitError::InvalidRunState
        );
        run::authorize_run_signer(
            &run_account,
            ctx.accounts.session_token.as_ref(),
            &ctx.accounts.payer,
        )?;
        run::mark_delegated(&mut run_account)?;
        {
            let mut data = ctx.accounts.run.try_borrow_mut_data()?;
            run_account.serialize(&mut &mut data[8..])?;
        }

        let validator = ctx.accounts.config.er_validator;
        let cup_key = ctx.accounts.cup.key();
        let player_key = ctx.accounts.player.key();
        let attempt_seed = [attempt];
        let signer_seeds: &[&[u8]] = &[
            RUN_SEED,
            cup_key.as_ref(),
            player_key.as_ref(),
            &attempt_seed,
        ];
        ctx.accounts.delegate_run(
            &ctx.accounts.payer,
            signer_seeds,
            DelegateConfig {
                validator: Some(validator),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    pub fn submit_batch(
        ctx: Context<SubmitBatch>,
        batch_index: u16,
        actions: Vec<u8>,
    ) -> Result<()> {
        let run_key = ctx.accounts.run.key();
        let run = &mut ctx.accounts.run;
        run::validate_run_pda(run, run_key)?;
        run::authorize_run_signer(
            run,
            ctx.accounts.session_token.as_ref(),
            &ctx.accounts.payer,
        )?;
        run::advance_run_batch(run, batch_index, &actions)
    }

    pub fn finalize_run(ctx: Context<FinalizeRun>) -> Result<()> {
        let mut run_account = run::read_run(&ctx.accounts.run)?;
        run::authorize_run_signer(
            &run_account,
            ctx.accounts.session_token.as_ref(),
            &ctx.accounts.payer,
        )?;
        run::finalize_state(&mut run_account, Clock::get()?.slot)?;
        {
            let mut data = ctx.accounts.run.try_borrow_mut_data()?;
            run_account.serialize(&mut &mut data[8..])?;
        }

        // Schedule one atomic base-layer commit and undelegation. The finalized
        // state guard above makes a retry fail before this CPI can run again.
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[ctx.accounts.run.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }

    pub fn settle_run(ctx: Context<SettleRun>) -> Result<()> {
        let run_key = ctx.accounts.run.key();
        let cup_key = ctx.accounts.cup.key();
        settle::apply(
            &mut ctx.accounts.run,
            &mut ctx.accounts.cup,
            &mut ctx.accounts.profile,
            &mut ctx.accounts.entry,
            &mut ctx.accounts.leaderboard,
            run_key,
            cup_key,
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

    pub fn fund_cup(ctx: Context<FundCup>) -> Result<()> {
        let prize_total = ctx.accounts.cup.prize_total;
        cup::fund(
            &mut ctx.accounts.cup,
            ctx.accounts.sponsor.key(),
            ctx.accounts.sponsor_token_account.amount,
        )?;

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                token::Transfer {
                    from: ctx.accounts.sponsor_token_account.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.sponsor.to_account_info(),
                },
            ),
            prize_total,
        )
    }

    pub fn open_cup(ctx: Context<OpenCup>) -> Result<()> {
        cup::open(
            &mut ctx.accounts.cup,
            &ctx.accounts.course,
            ctx.accounts.sponsor.key(),
            Clock::get()?.unix_timestamp,
        )
    }

    pub fn close_cup(ctx: Context<CloseCup>) -> Result<()> {
        cup::close(&mut ctx.accounts.cup, Clock::get()?.unix_timestamp)
    }

    pub fn claim_prize(ctx: Context<ClaimPrize>) -> Result<()> {
        let amount = claim::apply(
            &ctx.accounts.cup,
            &mut ctx.accounts.leaderboard,
            &mut ctx.accounts.profile,
            ctx.accounts.cup.key(),
            ctx.accounts.wallet.key(),
            Clock::get()?.unix_timestamp,
        )?;
        vault::transfer(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.winner_token_account,
            &ctx.accounts.cup,
            amount,
        )
    }

    pub fn cancel_cup(ctx: Context<CancelCup>) -> Result<()> {
        let refund = cup::cancel(
            &mut ctx.accounts.cup,
            ctx.accounts.sponsor.key(),
            ctx.accounts.vault.amount,
        )?;
        if refund == 0 {
            return Ok(());
        }

        vault::transfer(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.sponsor_token_account,
            &ctx.accounts.cup,
            refund,
        )
    }

    pub fn reclaim_unclaimed(ctx: Context<ReclaimUnclaimed>) -> Result<()> {
        let remainder = cup::reclaim(
            &mut ctx.accounts.cup,
            ctx.accounts.sponsor.key(),
            Clock::get()?.unix_timestamp,
            ctx.accounts.vault.amount,
        )?;
        if remainder == 0 {
            return Ok(());
        }

        vault::transfer(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.sponsor_token_account,
            &ctx.accounts.cup,
            remainder,
        )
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
        require_keys_eq!(
            ctx.accounts.vrf_program_identity.key(),
            course::SCOPED_VRF_IDENTITY,
            SkillCircuitError::InvalidVrfCallback
        );
        require!(
            ctx.accounts.vrf_program_identity.is_signer,
            SkillCircuitError::InvalidVrfCallback
        );
        require_keys_eq!(
            *ctx.accounts.course.owner,
            crate::ID,
            SkillCircuitError::InvalidVrfCallback
        );

        let mut course_account = {
            let data = ctx.accounts.course.try_borrow_data()?;
            require!(
                data.len() >= 8 + Course::INIT_SPACE && &data[..8] == Course::DISCRIMINATOR,
                SkillCircuitError::InvalidCourseState
            );
            Course::deserialize(&mut &data[8..])?
        };
        let result = course::apply_callback(
            &mut course_account,
            ctx.accounts.vrf_program_identity.key(),
            cup,
            request_reference,
            randomness,
            Clock::get()?.slot,
        );
        if result.is_ok() {
            let mut data = ctx.accounts.course.try_borrow_mut_data()?;
            course_account.serialize(&mut &mut data[8..])?;
        }
        result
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
#[instruction(attempt: u8)]
pub struct StartRun<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    pub session_signer: Signer<'info>,
    pub session_token: Account<'info, SessionToken>,
    #[account(
        seeds = [PROFILE_SEED, wallet.key().as_ref()],
        bump,
        has_one = wallet
    )]
    pub profile: Account<'info, PlayerProfile>,
    pub cup: Account<'info, Cup>,
    #[account(
        seeds = [COURSE_SEED, cup.key().as_ref()],
        bump,
        constraint = course.cup == cup.key() @ SkillCircuitError::InvalidCourseState
    )]
    pub course: Account<'info, Course>,
    #[account(
        init_if_needed,
        payer = wallet,
        space = 8 + PlayerCupEntry::INIT_SPACE,
        seeds = [ENTRY_SEED, cup.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub entry: Account<'info, PlayerCupEntry>,
    #[account(
        init,
        payer = wallet,
        space = 8 + Run::INIT_SPACE,
        seeds = [RUN_SEED, cup.key().as_ref(), wallet.key().as_ref(), &[attempt]],
        bump
    )]
    pub run: Account<'info, Run>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
#[instruction(attempt: u8)]
pub struct DelegateRun<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub cup: Account<'info, Cup>,
    /// CHECK: PDA seed input; the deserialized Run is checked against this key.
    pub player: UncheckedAccount<'info>,
    /// CHECK: The only account delegated; loaded as Run before the SDK CPI.
    #[account(
        mut,
        del,
        seeds = [RUN_SEED, cup.key().as_ref(), player.key().as_ref(), &[attempt]],
        bump
    )]
    pub run: UncheckedAccount<'info>,
    pub session_token: Option<Account<'info, SessionToken>>,
}

#[derive(Accounts)]
pub struct SubmitBatch<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub run: Account<'info, Run>,
    pub session_token: Option<Account<'info, SessionToken>>,
}

#[commit]
#[derive(Accounts)]
pub struct FinalizeRun<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: Loaded as a Run before finalization and passed untyped to the
    /// commit-and-undelegate CPI, which restores base-layer ownership.
    #[account(mut)]
    pub run: UncheckedAccount<'info>,
    pub session_token: Option<Account<'info, SessionToken>>,
}

#[derive(Accounts)]
pub struct SettleRun<'info> {
    /// Any wallet may pay to certify another player's finalized Run.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [RUN_SEED, run.cup.as_ref(), run.player.as_ref(), &[run.attempt]],
        bump
    )]
    pub run: Account<'info, Run>,
    #[account(mut, constraint = cup.key() == run.cup @ SkillCircuitError::InvalidRunState)]
    pub cup: Account<'info, Cup>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, run.player.as_ref()],
        bump,
        constraint = profile.wallet == run.player @ SkillCircuitError::InvalidRunState
    )]
    pub profile: Account<'info, PlayerProfile>,
    #[account(
        mut,
        seeds = [ENTRY_SEED, run.cup.as_ref(), run.player.as_ref()],
        bump,
        constraint = entry.wallet == run.player @ SkillCircuitError::InvalidRunState,
        constraint = entry.cup == run.cup @ SkillCircuitError::InvalidRunState
    )]
    pub entry: Account<'info, PlayerCupEntry>,
    /// Boxed so Anchor's generated account frame stays below the Solana stack limit.
    #[account(
        mut,
        seeds = [LEADERBOARD_SEED, run.cup.as_ref()],
        bump,
        constraint = leaderboard.cup == run.cup @ SkillCircuitError::InvalidRunState
    )]
    pub leaderboard: Box<Account<'info, CupLeaderboard>>,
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

#[derive(Accounts)]
pub struct FundCup<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(has_one = usdc_mint)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, has_one = sponsor)]
    pub cup: Account<'info, Cup>,
    #[account(mut, token::mint = usdc_mint, token::authority = sponsor)]
    pub sponsor_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [VAULT_SEED, cup.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = cup
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OpenCup<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(mut, has_one = sponsor)]
    pub cup: Account<'info, Cup>,
    #[account(
        seeds = [COURSE_SEED, cup.key().as_ref()],
        bump,
        constraint = course.cup == cup.key() @ SkillCircuitError::InvalidCourseState
    )]
    pub course: Account<'info, Course>,
}

#[derive(Accounts)]
pub struct CloseCup<'info> {
    #[account(mut)]
    pub cup: Account<'info, Cup>,
}

#[derive(Accounts)]
pub struct ClaimPrize<'info> {
    /// Only the winner wallet can sign. No session token or session signer is
    /// accepted by this instruction.
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, wallet.key().as_ref()],
        bump,
        has_one = wallet
    )]
    pub profile: Account<'info, PlayerProfile>,
    #[account(
        seeds = [CUP_SEED, cup.sponsor.as_ref(), &cup.nonce.to_le_bytes()],
        bump
    )]
    pub cup: Account<'info, Cup>,
    /// Boxed so Anchor's generated account frame stays below the Solana stack limit.
    #[account(
        mut,
        seeds = [LEADERBOARD_SEED, cup.key().as_ref()],
        bump,
        constraint = leaderboard.cup == cup.key() @ SkillCircuitError::InvalidRunState
    )]
    pub leaderboard: Box<Account<'info, CupLeaderboard>>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, cup.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = cup
    )]
    pub vault: Account<'info, TokenAccount>,
    /// The destination is the winner's canonical associated token account, not
    /// a caller-supplied authority or token account.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = wallet,
        associated_token::token_program = token_program
    )]
    pub winner_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CancelCup<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(has_one = usdc_mint)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, has_one = sponsor)]
    pub cup: Account<'info, Cup>,
    #[account(mut, token::mint = usdc_mint, token::authority = sponsor)]
    pub sponsor_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [VAULT_SEED, cup.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = cup
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ReclaimUnclaimed<'info> {
    #[account(mut)]
    pub sponsor: Signer<'info>,
    #[account(has_one = usdc_mint)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, has_one = sponsor)]
    pub cup: Account<'info, Cup>,
    #[account(mut, token::mint = usdc_mint, token::authority = sponsor)]
    pub sponsor_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [VAULT_SEED, cup.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = cup
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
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
    /// CHECK: Authenticated explicitly against the scoped VRF identity.
    pub vrf_program_identity: UncheckedAccount<'info>,
    /// CHECK: Course owner, discriminator, and data are validated in the handler.
    #[account(mut)]
    pub course: UncheckedAccount<'info>,
}
