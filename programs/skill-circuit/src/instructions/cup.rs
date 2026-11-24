use anchor_lang::prelude::*;

use crate::state::{Cup, CupLeaderboard, CupState};

pub fn apply(
    cup: &mut Cup,
    leaderboard: &mut CupLeaderboard,
    sponsor: Pubkey,
    cup_key: Pubkey,
    nonce: u64,
    title_hash: [u8; 32],
    prize_total: u64,
    starts_at: i64,
    ends_at: i64,
    claim_deadline: i64,
    min_rating_points: u64,
    bump: u8,
    leaderboard_bump: u8,
) -> Result<()> {
    require!(
        prize_total > 0,
        crate::errors::SkillCircuitError::InvalidPrizeSplit
    );
    require!(
        starts_at < ends_at && ends_at < claim_deadline,
        crate::errors::SkillCircuitError::InvalidCupSchedule
    );

    let prize_first = prize_total / 2;
    let prize_second = (prize_total / 10) * 3 + (prize_total % 10) * 3 / 10;
    let prize_third = prize_total - prize_first - prize_second;

    cup.sponsor = sponsor;
    cup.nonce = nonce;
    cup.title_hash = title_hash;
    cup.prize_total = prize_total;
    cup.prize_first = prize_first;
    cup.prize_second = prize_second;
    cup.prize_third = prize_third;
    cup.starts_at = starts_at;
    cup.ends_at = ends_at;
    cup.claim_deadline = claim_deadline;
    cup.min_rating_points = min_rating_points;
    cup.settled_entries = 0;
    cup.state = CupState::Draft;
    cup.bump = bump;

    leaderboard.cup = cup_key;
    leaderboard.entries = [Default::default(); crate::state::LEADERBOARD_SIZE];
    leaderboard.bump = leaderboard_bump;
    Ok(())
}
