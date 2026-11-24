use anchor_lang::prelude::*;

use crate::state::Config;

pub fn apply(
    config: &mut Config,
    authority: Pubkey,
    usdc_mint: Pubkey,
    vrf_queue: Pubkey,
    er_validator: Pubkey,
    bump: u8,
) -> Result<()> {
    config.authority = authority;
    config.usdc_mint = usdc_mint;
    config.vrf_queue = vrf_queue;
    config.er_validator = er_validator;
    config.bump = bump;
    Ok(())
}
