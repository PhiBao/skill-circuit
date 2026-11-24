use anchor_lang::prelude::*;

use crate::errors::SkillCircuitError;
use crate::state::{Course, CourseState, Cup, CupLeaderboard, CupState};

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

fn require_sponsor(cup: &Cup, sponsor: Pubkey) -> Result<()> {
    require_keys_eq!(cup.sponsor, sponsor, SkillCircuitError::Unauthorized);
    Ok(())
}

/// Validate a funding attempt before the handler transfers exactly `prize_total`.
pub fn fund(cup: &mut Cup, sponsor: Pubkey, sponsor_balance: u64) -> Result<()> {
    require_sponsor(cup, sponsor)?;
    require!(
        cup.state == CupState::Draft,
        SkillCircuitError::InvalidCupState
    );
    require!(
        sponsor_balance >= cup.prize_total,
        SkillCircuitError::InsufficientFunds
    );
    cup.state = CupState::Funded;
    Ok(())
}

pub fn open(cup: &mut Cup, course: &Course, sponsor: Pubkey, now: i64) -> Result<()> {
    require_sponsor(cup, sponsor)?;
    require!(
        cup.state == CupState::Funded,
        SkillCircuitError::InvalidCupState
    );
    require!(
        course.state == CourseState::Seeded,
        SkillCircuitError::InvalidCourseState
    );
    require!(now >= cup.starts_at, SkillCircuitError::CupNotStarted);
    cup.state = CupState::Open;
    Ok(())
}

pub fn close(cup: &mut Cup, now: i64) -> Result<()> {
    require!(
        cup.state == CupState::Open,
        SkillCircuitError::InvalidCupState
    );
    require!(now >= cup.ends_at, SkillCircuitError::CupNotEnded);
    cup.state = CupState::Closed;
    Ok(())
}

/// Return the amount the handler must refund from the program-custodied vault.
pub fn cancel(cup: &mut Cup, sponsor: Pubkey, vault_balance: u64) -> Result<u64> {
    require_sponsor(cup, sponsor)?;
    require!(
        matches!(cup.state, CupState::Draft | CupState::Funded),
        SkillCircuitError::InvalidCupState
    );

    let refund = if cup.state == CupState::Funded {
        require!(
            vault_balance >= cup.prize_total,
            SkillCircuitError::InsufficientFunds
        );
        cup.prize_total
    } else {
        0
    };
    cup.state = CupState::Cancelled;
    Ok(refund)
}

/// Return only what is actually left in the vault after winner claims.
pub fn reclaim(cup: &mut Cup, sponsor: Pubkey, now: i64, vault_balance: u64) -> Result<u64> {
    require_sponsor(cup, sponsor)?;
    require!(
        cup.state == CupState::Closed,
        SkillCircuitError::InvalidCupState
    );
    require!(
        now >= cup.claim_deadline,
        SkillCircuitError::ClaimWindowOpen
    );
    Ok(vault_balance)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPONSOR: [u8; 32] = [1; 32];
    const OTHER: [u8; 32] = [2; 32];
    const CUP: [u8; 32] = [3; 32];
    const PRIZE: u64 = 1_000_000;
    const START: i64 = 100;
    const END: i64 = 200;
    const DEADLINE: i64 = 300;

    fn sponsor() -> Pubkey {
        Pubkey::new_from_array(SPONSOR)
    }

    fn cup(state: CupState) -> Cup {
        Cup {
            sponsor: sponsor(),
            nonce: 7,
            title_hash: [0; 32],
            prize_total: PRIZE,
            prize_first: 500_000,
            prize_second: 300_000,
            prize_third: 200_000,
            starts_at: START,
            ends_at: END,
            claim_deadline: DEADLINE,
            min_rating_points: 0,
            settled_entries: 0,
            state,
            bump: 4,
        }
    }

    fn course(state: CourseState) -> Course {
        Course {
            cup: Pubkey::new_from_array(CUP),
            state,
            seed: 42,
            seed_slot: 50,
            vrf_request: Pubkey::new_from_array([5; 32]),
            bump: 6,
        }
    }

    fn assert_error_name<T: std::fmt::Debug>(result: Result<T>, expected: &str) {
        match result.unwrap_err() {
            Error::AnchorError(error) => assert_eq!(error.error_name, expected),
            other => panic!("expected Anchor error {expected}, got {other:?}"),
        }
    }

    #[test]
    fn funding_rejects_underfunding_and_only_accepts_a_draft_cup_once() {
        let mut cup = cup(CupState::Draft);

        assert_error_name(fund(&mut cup, sponsor(), PRIZE - 1), "InsufficientFunds");
        assert_eq!(cup.state, CupState::Draft);

        fund(&mut cup, sponsor(), PRIZE).unwrap();
        assert_eq!(cup.state, CupState::Funded);
        assert_error_name(fund(&mut cup, sponsor(), PRIZE * 2), "InvalidCupState");
        assert_eq!(cup.state, CupState::Funded);
    }

    #[test]
    fn sponsor_only_guards_cover_funding_open_cancel_and_reclaim() {
        let other = Pubkey::new_from_array(OTHER);

        let mut draft = cup(CupState::Draft);
        assert_error_name(fund(&mut draft, other, PRIZE), "Unauthorized");
        assert_eq!(draft.state, CupState::Draft);

        let mut funded = cup(CupState::Funded);
        assert_error_name(
            open(&mut funded, &course(CourseState::Seeded), other, START),
            "Unauthorized",
        );
        assert_error_name(cancel(&mut funded, other, PRIZE), "Unauthorized");
        assert_eq!(funded.state, CupState::Funded);

        let mut closed = cup(CupState::Closed);
        assert_error_name(reclaim(&mut closed, other, DEADLINE, PRIZE), "Unauthorized");
    }

    #[test]
    fn open_requires_a_funded_seeded_cup_at_or_after_start() {
        let mut draft = cup(CupState::Draft);
        assert_error_name(
            open(&mut draft, &course(CourseState::Seeded), sponsor(), START),
            "InvalidCupState",
        );

        let mut pending = cup(CupState::Funded);
        assert_error_name(
            open(
                &mut pending,
                &course(CourseState::Pending),
                sponsor(),
                START,
            ),
            "InvalidCourseState",
        );
        assert_eq!(pending.state, CupState::Funded);

        let mut early = cup(CupState::Funded);
        assert_error_name(
            open(
                &mut early,
                &course(CourseState::Seeded),
                sponsor(),
                START - 1,
            ),
            "CupNotStarted",
        );
        assert_eq!(early.state, CupState::Funded);

        open(&mut early, &course(CourseState::Seeded), sponsor(), START).unwrap();
        assert_eq!(early.state, CupState::Open);
        assert_error_name(
            open(
                &mut early,
                &course(CourseState::Seeded),
                sponsor(),
                START + 1,
            ),
            "InvalidCupState",
        );
    }

    #[test]
    fn cancel_handles_draft_and_refunds_a_funded_cup_exactly_once() {
        let mut draft = cup(CupState::Draft);
        assert_eq!(cancel(&mut draft, sponsor(), 0).unwrap(), 0);
        assert_eq!(draft.state, CupState::Cancelled);

        let mut funded = cup(CupState::Funded);
        assert_eq!(cancel(&mut funded, sponsor(), PRIZE + 99).unwrap(), PRIZE);
        assert_eq!(funded.state, CupState::Cancelled);
        assert_error_name(cancel(&mut funded, sponsor(), PRIZE), "InvalidCupState");

        let mut underfunded_vault = cup(CupState::Funded);
        assert_error_name(
            cancel(&mut underfunded_vault, sponsor(), PRIZE - 1),
            "InsufficientFunds",
        );
        assert_eq!(underfunded_vault.state, CupState::Funded);
    }

    #[test]
    fn close_is_permissionless_only_for_an_open_cup_after_end() {
        let mut funded = cup(CupState::Funded);
        assert_error_name(close(&mut funded, END), "InvalidCupState");

        let mut early = cup(CupState::Open);
        assert_error_name(close(&mut early, END - 1), "CupNotEnded");
        assert_eq!(early.state, CupState::Open);

        close(&mut early, END).unwrap();
        assert_eq!(early.state, CupState::Closed);
        assert_error_name(close(&mut early, END + 1), "InvalidCupState");
    }

    #[test]
    fn reclaim_waits_for_deadline_and_returns_only_the_vault_remainder() {
        let mut early = cup(CupState::Closed);
        assert_error_name(
            reclaim(&mut early, sponsor(), DEADLINE - 1, PRIZE),
            "ClaimWindowOpen",
        );

        let remainder = 275_000;
        assert_eq!(
            reclaim(&mut early, sponsor(), DEADLINE, remainder).unwrap(),
            remainder
        );
        assert_eq!(early.state, CupState::Closed);
        assert_eq!(reclaim(&mut early, sponsor(), DEADLINE + 1, 0).unwrap(), 0);
    }
}
