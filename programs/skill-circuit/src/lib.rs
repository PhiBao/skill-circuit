use anchor_lang::prelude::*;

pub mod game;

declare_id!("5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA");

#[program]
pub mod skill_circuit {
    use super::*;

    pub fn initialize(_ctx: Context<Initialize>) -> Result<()> {
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
}
