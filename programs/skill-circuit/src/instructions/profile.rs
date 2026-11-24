use anchor_lang::prelude::*;

use crate::state::PlayerProfile;

pub fn apply(profile: &mut PlayerProfile, wallet: Pubkey, bump: u8) -> Result<()> {
    profile.wallet = wallet;
    profile.rating_points = 0;
    profile.verified_runs = 0;
    profile.best_score = 0;
    profile.podiums = 0;
    profile.last_settled_run = Pubkey::default();
    profile.bump = bump;
    Ok(())
}
