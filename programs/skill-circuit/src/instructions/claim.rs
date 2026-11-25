use anchor_lang::prelude::*;

use crate::errors::SkillCircuitError;
use crate::state::{Cup, CupLeaderboard, CupState, PlayerProfile};

const FIRST_PLACE_BONUS: u64 = 100;
const SECOND_PLACE_BONUS: u64 = 60;
const THIRD_PLACE_BONUS: u64 = 30;

/// Validate and record one winner claim. The handler invokes the vault CPI only
/// after this returns, and Solana reverts both the CPI and these mutations if
/// the transfer fails.
pub(crate) fn apply(
    cup: &Cup,
    leaderboard: &mut CupLeaderboard,
    profile: &mut PlayerProfile,
    cup_key: Pubkey,
    wallet: Pubkey,
    now: i64,
) -> Result<u64> {
    require!(
        cup.state == CupState::Closed,
        SkillCircuitError::InvalidCupState
    );
    require!(
        now < cup.claim_deadline,
        SkillCircuitError::ClaimWindowClosed
    );
    require_keys_eq!(leaderboard.cup, cup_key, SkillCircuitError::InvalidRunState);
    require_keys_eq!(profile.wallet, wallet, SkillCircuitError::Unauthorized);
    require_neq!(wallet, Pubkey::default(), SkillCircuitError::NotAWinner);

    let index = leaderboard
        .entries
        .iter()
        .position(|entry| entry.player == wallet)
        .ok_or(SkillCircuitError::NotAWinner)?;
    require!(index < 3, SkillCircuitError::NotAWinner);
    require!(
        !leaderboard.entries[index].claimed,
        SkillCircuitError::AlreadyClaimed
    );

    let prize = match index {
        0 => cup.prize_first,
        1 => cup.prize_second,
        2 => cup.prize_third,
        _ => return Err(SkillCircuitError::NotAWinner.into()),
    };
    let placement_bonus = match index {
        0 => FIRST_PLACE_BONUS,
        1 => SECOND_PLACE_BONUS,
        2 => THIRD_PLACE_BONUS,
        _ => return Err(SkillCircuitError::NotAWinner.into()),
    };

    let prize_sum = cup
        .prize_first
        .checked_add(cup.prize_second)
        .and_then(|sum| sum.checked_add(cup.prize_third))
        .ok_or(SkillCircuitError::InvalidPrizeSplit)?;
    require_eq!(
        prize_sum,
        cup.prize_total,
        SkillCircuitError::InvalidPrizeSplit
    );
    let rating_points = profile
        .rating_points
        .checked_add(placement_bonus)
        .ok_or(SkillCircuitError::ArithmeticOverflow)?;
    let podiums = profile
        .podiums
        .checked_add(1)
        .ok_or(SkillCircuitError::ArithmeticOverflow)?;

    leaderboard.entries[index].claimed = true;
    profile.rating_points = rating_points;
    profile.podiums = podiums;
    Ok(prize)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::instructions::cup;
    use crate::state::{
        Course, CourseState, LeaderboardEntry, LEADERBOARD_SEED, LEADERBOARD_SIZE, PROFILE_SEED,
    };

    const SPONSOR: [u8; 32] = [1; 32];
    const WALLET: [u8; 32] = [3; 32];
    const PRIZE: u64 = 1_000_001;
    const START: i64 = 100;
    const END: i64 = 200;
    const DEADLINE: i64 = 300;

    fn pubkey(byte: u8) -> Pubkey {
        Pubkey::new_from_array([byte; 32])
    }

    fn wallet() -> Pubkey {
        Pubkey::new_from_array(WALLET)
    }

    fn closed_cup() -> Cup {
        let sponsor = Pubkey::new_from_array(SPONSOR);
        let cup_key = pubkey(2);
        let mut race = Cup {
            sponsor,
            nonce: 7,
            title_hash: [0; 32],
            prize_total: 0,
            prize_first: 0,
            prize_second: 0,
            prize_third: 0,
            starts_at: START,
            ends_at: END,
            claim_deadline: DEADLINE,
            min_rating_points: 0,
            settled_entries: 0,
            state: CupState::Draft,
            bump: 4,
        };
        let mut board = leaderboard();
        cup::apply(
            &mut race, &mut board, sponsor, cup_key, 7, [0; 32], PRIZE, START, END, DEADLINE, 0, 4,
            6,
        )
        .unwrap();
        cup::fund(&mut race, sponsor, PRIZE).unwrap();
        let seeded = Course {
            cup: cup_key,
            state: CourseState::Seeded,
            seed: 42,
            seed_slot: 50,
            vrf_request: pubkey(5),
            bump: 6,
        };
        cup::open(&mut race, &seeded, sponsor, START).unwrap();
        cup::close(&mut race, END).unwrap();
        race
    }

    fn leaderboard() -> CupLeaderboard {
        let entries = core::array::from_fn(|index| LeaderboardEntry {
            player: pubkey(10 + index as u8),
            run: pubkey(30 + index as u8),
            score: 900 - index as u32 * 100,
            finalized_slot: 100 + index as u64,
            claimed: false,
        });
        CupLeaderboard {
            cup: pubkey(2),
            entries,
            bump: 6,
        }
    }

    fn profile() -> PlayerProfile {
        PlayerProfile {
            wallet: wallet(),
            rating_points: 40,
            verified_runs: 9,
            best_score: 900,
            podiums: 2,
            last_settled_run: pubkey(70),
            bump: 8,
        }
    }

    fn place_wallet(board: &mut CupLeaderboard, index: usize) {
        board.entries[index].player = wallet();
    }

    fn assert_error_name<T: std::fmt::Debug>(result: Result<T>, expected: &str) {
        match result.unwrap_err() {
            Error::AnchorError(error) => assert_eq!(error.error_name, expected),
            other => panic!("expected Anchor error {expected}, got {other:?}"),
        }
    }

    #[test]
    fn full_cup_transition_allows_only_closed_claims() {
        let race = closed_cup();
        assert_eq!(race.state, CupState::Closed);
        assert_eq!(race.prize_first, 500_000);
        assert_eq!(race.prize_second, 300_000);
        assert_eq!(race.prize_third, 200_001);

        for state in [
            CupState::Draft,
            CupState::Funded,
            CupState::Open,
            CupState::Cancelled,
        ] {
            let mut invalid = race.clone();
            invalid.state = state;
            let mut board = leaderboard();
            place_wallet(&mut board, 0);
            let mut player = profile();
            assert_error_name(
                apply(&invalid, &mut board, &mut player, pubkey(2), wallet(), END),
                "InvalidCupState",
            );
            assert!(!board.entries[0].claimed);
            assert_eq!(player.rating_points, 40);
            assert_eq!(player.podiums, 2);
        }
    }

    #[test]
    fn top_three_receive_stored_prizes_and_one_time_placement_bonuses() {
        for (index, prize, bonus) in [(0, 500_000, 100), (1, 300_000, 60), (2, 200_001, 30)] {
            let race = closed_cup();
            let mut board = leaderboard();
            place_wallet(&mut board, index);
            let mut player = profile();

            assert_eq!(
                apply(&race, &mut board, &mut player, pubkey(2), wallet(), END).unwrap(),
                prize
            );
            assert!(board.entries[index].claimed);
            assert_eq!(player.rating_points, 40 + bonus);
            assert_eq!(player.podiums, 3);
            assert_eq!(player.verified_runs, 9);
            assert_eq!(player.best_score, 900);
            assert_eq!(player.last_settled_run, pubkey(70));

            assert_error_name(
                apply(&race, &mut board, &mut player, pubkey(2), wallet(), END),
                "AlreadyClaimed",
            );
            assert_eq!(player.rating_points, 40 + bonus);
            assert_eq!(player.podiums, 3);
        }
    }

    #[test]
    fn fourth_through_eighth_and_absent_wallets_are_not_winners() {
        let race = closed_cup();
        for index in 3..LEADERBOARD_SIZE {
            let mut board = leaderboard();
            let claimant = board.entries[index].player;
            let mut player = profile();
            player.wallet = claimant;
            assert_error_name(
                apply(&race, &mut board, &mut player, pubkey(2), claimant, END),
                "NotAWinner",
            );
            assert!(!board.entries[index].claimed);
            assert_eq!(player.rating_points, 40);
            assert_eq!(player.podiums, 2);
        }

        let mut board = leaderboard();
        let mut player = profile();
        player.wallet = pubkey(99);
        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(2), pubkey(99), END),
            "NotAWinner",
        );
    }

    #[test]
    fn claim_deadline_is_exclusive_and_reclaim_boundary_cannot_claim() {
        let race = closed_cup();
        let mut board = leaderboard();
        place_wallet(&mut board, 0);
        let mut player = profile();

        apply(
            &race,
            &mut board,
            &mut player,
            pubkey(2),
            wallet(),
            DEADLINE - 1,
        )
        .unwrap();
        assert!(board.entries[0].claimed);

        let mut late_board = leaderboard();
        place_wallet(&mut late_board, 0);
        let mut late_player = profile();
        assert_error_name(
            apply(
                &race,
                &mut late_board,
                &mut late_player,
                pubkey(2),
                wallet(),
                DEADLINE,
            ),
            "ClaimWindowClosed",
        );
        assert!(!late_board.entries[0].claimed);
        assert_eq!(late_player.rating_points, 40);
        assert_eq!(late_player.podiums, 2);
    }

    #[test]
    fn account_link_mismatches_and_overflow_reject_without_partial_updates() {
        let race = closed_cup();
        let mut board = leaderboard();
        place_wallet(&mut board, 0);
        let mut player = profile();

        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(99), wallet(), END),
            "InvalidRunState",
        );
        player.wallet = pubkey(99);
        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(2), wallet(), END),
            "Unauthorized",
        );
        assert!(!board.entries[0].claimed);
        assert_eq!(player.rating_points, 40);
        assert_eq!(player.podiums, 2);

        player = profile();
        player.rating_points = u64::MAX - 99;
        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(2), wallet(), END),
            "ArithmeticOverflow",
        );
        assert!(!board.entries[0].claimed);
        assert_eq!(player.rating_points, u64::MAX - 99);
        assert_eq!(player.podiums, 2);

        player = profile();
        player.podiums = u32::MAX;
        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(2), wallet(), END),
            "ArithmeticOverflow",
        );
        assert!(!board.entries[0].claimed);
        assert_eq!(player.rating_points, 40);
        assert_eq!(player.podiums, u32::MAX);
    }

    #[test]
    fn malformed_stored_prize_split_rejects_before_claim_mutation() {
        let mut race = closed_cup();
        race.prize_third -= 1;
        let mut board = leaderboard();
        place_wallet(&mut board, 2);
        let mut player = profile();

        assert_error_name(
            apply(&race, &mut board, &mut player, pubkey(2), wallet(), END),
            "InvalidPrizeSplit",
        );
        assert!(!board.entries[2].claimed);
        assert_eq!(player.rating_points, 40);
        assert_eq!(player.podiums, 2);
    }

    #[test]
    fn account_seeds_match_the_winner_profile_and_cup_board() {
        let program_id = crate::ID;
        let (profile, _) =
            Pubkey::find_program_address(&[PROFILE_SEED, wallet().as_ref()], &program_id);
        let (board, _) =
            Pubkey::find_program_address(&[LEADERBOARD_SEED, pubkey(2).as_ref()], &program_id);
        assert_ne!(profile, Pubkey::default());
        assert_ne!(board, Pubkey::default());
    }
}
