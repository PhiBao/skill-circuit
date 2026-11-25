use std::cmp::Ordering;

use anchor_lang::prelude::*;

use crate::errors::SkillCircuitError;
use crate::game::{MAX_TICKS, RULES_VERSION};
use crate::state::{
    Cup, CupLeaderboard, CupState, LeaderboardEntry, PlayerCupEntry, PlayerProfile, Run, RunState,
    LEADERBOARD_SIZE, MAX_ATTEMPTS,
};

/// Settle one undelegated, finalized Run on the base layer. The caller is only
/// a fee payer: every score, wallet, cup, and rank value comes from program
/// accounts. All validation and checked arithmetic happen before any mutation.
#[allow(clippy::too_many_arguments)]
pub fn apply(
    run: &mut Run,
    cup: &mut Cup,
    profile: &mut PlayerProfile,
    entry: &mut PlayerCupEntry,
    leaderboard: &mut CupLeaderboard,
    run_key: Pubkey,
    cup_key: Pubkey,
) -> Result<()> {
    require!(
        run.state == RunState::Finalized,
        SkillCircuitError::InvalidRunState
    );
    require_neq!(run.finalized_slot, 0, SkillCircuitError::InvalidRunState);
    require_eq!(
        run.rules_version,
        RULES_VERSION,
        SkillCircuitError::InvalidRunState
    );
    require!(
        run.next_tick == MAX_TICKS || run.shields == 0,
        SkillCircuitError::InvalidRunState
    );
    require!(
        cup.state == CupState::Open,
        SkillCircuitError::InvalidCupState
    );
    require_keys_eq!(run.cup, cup_key, SkillCircuitError::InvalidRunState);
    require_keys_eq!(
        run.player,
        profile.wallet,
        SkillCircuitError::InvalidRunState
    );
    require_keys_eq!(entry.wallet, run.player, SkillCircuitError::InvalidRunState);
    require_keys_eq!(entry.cup, cup_key, SkillCircuitError::InvalidRunState);
    require_keys_eq!(leaderboard.cup, cup_key, SkillCircuitError::InvalidRunState);
    require!(
        run.attempt >= 1
            && run.attempt <= MAX_ATTEMPTS
            && entry.attempts >= run.attempt
            && entry.settled_runs < MAX_ATTEMPTS,
        SkillCircuitError::InvalidRunState
    );

    let score_delta = run.score.saturating_sub(entry.best_score);
    let settled_runs = entry
        .settled_runs
        .checked_add(1)
        .ok_or(SkillCircuitError::InvalidRunState)?;
    let verified_runs = profile
        .verified_runs
        .checked_add(1)
        .ok_or(SkillCircuitError::InvalidRunState)?;
    let rating_points = profile
        .rating_points
        .checked_add(u64::from(score_delta))
        .ok_or(SkillCircuitError::InvalidRunState)?;
    let settled_entries = if entry.settled_runs == 0 {
        cup.settled_entries
            .checked_add(1)
            .ok_or(SkillCircuitError::InvalidRunState)?
    } else {
        cup.settled_entries
    };

    if run.score > entry.best_score {
        entry.best_run = run_key;
        entry.best_score = run.score;
    }
    entry.settled_runs = settled_runs;

    profile.rating_points = rating_points;
    profile.verified_runs = verified_runs;
    profile.best_score = profile.best_score.max(run.score);
    profile.last_settled_run = run_key;

    cup.settled_entries = settled_entries;
    insert(leaderboard, candidate(run, run_key));
    run.state = RunState::Settled;
    Ok(())
}

fn candidate(run: &Run, run_key: Pubkey) -> LeaderboardEntry {
    LeaderboardEntry {
        player: run.player,
        run: run_key,
        score: run.score,
        finalized_slot: run.finalized_slot,
        claimed: false,
    }
}

/// D15 ordering: score descending, then finalized slot ascending, then the Run
/// address ascending. `Ordering::Less` means the left entry ranks ahead.
fn rank_cmp(left: &LeaderboardEntry, right: &LeaderboardEntry) -> Ordering {
    right
        .score
        .cmp(&left.score)
        .then_with(|| left.finalized_slot.cmp(&right.finalized_slot))
        .then_with(|| left.run.as_ref().cmp(right.run.as_ref()))
}

fn ranks_before(left: &LeaderboardEntry, right: &LeaderboardEntry) -> bool {
    rank_cmp(left, right) == Ordering::Less
}

/// Keep one row per wallet, always representing that wallet's best ranked Run.
/// A full board only changes when the candidate outranks its current eighth row.
fn insert(leaderboard: &mut CupLeaderboard, mut candidate: LeaderboardEntry) {
    if let Some(index) = leaderboard
        .entries
        .iter()
        .position(|entry| entry.player == candidate.player)
    {
        let existing = leaderboard.entries[index];
        if !ranks_before(&candidate, &existing) {
            return;
        }
        candidate.claimed = existing.claimed;
        leaderboard.entries[index] = candidate;
        bubble_up(leaderboard, index);
        return;
    }

    let index = leaderboard
        .entries
        .iter()
        .position(|entry| entry.player == Pubkey::default())
        .unwrap_or(LEADERBOARD_SIZE - 1);
    if leaderboard.entries[index].player != Pubkey::default()
        && !ranks_before(&candidate, &leaderboard.entries[index])
    {
        return;
    }
    leaderboard.entries[index] = candidate;
    bubble_up(leaderboard, index);
}

fn bubble_up(leaderboard: &mut CupLeaderboard, mut index: usize) {
    while index > 0 && ranks_before(&leaderboard.entries[index], &leaderboard.entries[index - 1]) {
        leaderboard.entries.swap(index, index - 1);
        index -= 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pubkey(byte: u8) -> Pubkey {
        Pubkey::new_from_array([byte; 32])
    }

    fn cup() -> Cup {
        Cup {
            sponsor: pubkey(2),
            nonce: 7,
            title_hash: [0; 32],
            prize_total: 1_000_000,
            prize_first: 500_000,
            prize_second: 300_000,
            prize_third: 200_000,
            starts_at: 100,
            ends_at: 2_000,
            claim_deadline: 3_000,
            min_rating_points: 0,
            settled_entries: 0,
            state: CupState::Open,
            bump: 3,
        }
    }

    fn profile() -> PlayerProfile {
        PlayerProfile {
            wallet: pubkey(1),
            rating_points: 0,
            verified_runs: 0,
            best_score: 0,
            podiums: 0,
            last_settled_run: Pubkey::default(),
            bump: 4,
        }
    }

    fn entry() -> PlayerCupEntry {
        PlayerCupEntry {
            wallet: pubkey(1),
            cup: pubkey(10),
            attempts: 3,
            best_run: Pubkey::default(),
            best_score: 0,
            settled_runs: 0,
            bump: 5,
        }
    }

    fn leaderboard() -> CupLeaderboard {
        CupLeaderboard {
            cup: pubkey(10),
            entries: [LeaderboardEntry::default(); LEADERBOARD_SIZE],
            bump: 6,
        }
    }

    fn run(attempt: u8, score: u32, finalized_slot: u64) -> Run {
        Run {
            player: pubkey(1),
            cup: pubkey(10),
            course_seed: 42,
            attempt,
            state: RunState::Finalized,
            session_key: pubkey(7),
            session_token: pubkey(8),
            next_tick: MAX_TICKS,
            next_batch: 60,
            lane: 1,
            shields: 3,
            invulnerable_until: 0,
            score,
            orbs: 0,
            collisions: 0,
            checkpoint: [9; 32],
            started_slot: finalized_slot - 10,
            finalized_slot,
            rules_version: RULES_VERSION,
            bump: 9,
        }
    }

    fn assert_error_name<T: std::fmt::Debug>(result: Result<T>, expected: &str) {
        match result.unwrap_err() {
            Error::AnchorError(error) => assert_eq!(error.error_name, expected),
            other => panic!("expected Anchor error {expected}, got {other:?}"),
        }
    }

    #[test]
    fn settle_updates_entry_profile_board_and_cup_exactly_once() {
        let run_key = pubkey(20);
        let mut run = run(1, 125, 100);
        let mut race = cup();
        let mut player = profile();
        let mut player_entry = entry();
        let mut board = leaderboard();

        apply(
            &mut run,
            &mut race,
            &mut player,
            &mut player_entry,
            &mut board,
            run_key,
            pubkey(10),
        )
        .unwrap();

        assert_eq!(run.state, RunState::Settled);
        assert_eq!(player_entry.best_run, run_key);
        assert_eq!(player_entry.best_score, 125);
        assert_eq!(player_entry.settled_runs, 1);
        assert_eq!(player.rating_points, 125);
        assert_eq!(player.verified_runs, 1);
        assert_eq!(player.best_score, 125);
        assert_eq!(player.last_settled_run, run_key);
        assert_eq!(race.settled_entries, 1);
        assert_eq!(board.entries[0].player, pubkey(1));
        assert_eq!(board.entries[0].run, run_key);
        assert_eq!(board.entries[0].score, 125);
        assert_eq!(board.entries[0].finalized_slot, 100);
        assert!(!board.entries[0].claimed);
        assert!(board.entries[1..]
            .iter()
            .all(|entry| entry.player == Pubkey::default()));

        assert_error_name(
            apply(
                &mut run,
                &mut race,
                &mut player,
                &mut player_entry,
                &mut board,
                run_key,
                pubkey(10),
            ),
            "InvalidRunState",
        );
        assert_eq!(player.rating_points, 125);
        assert_eq!(player.verified_runs, 1);
        assert_eq!(player_entry.settled_runs, 1);
        assert_eq!(race.settled_entries, 1);
        assert_eq!(board.entries[0].run, run_key);
    }

    #[test]
    fn rating_uses_only_the_cup_best_delta_and_verified_runs_count_every_settle() {
        let mut race = cup();
        let mut player = profile();
        let mut player_entry = entry();
        let mut board = leaderboard();
        let first_key = pubkey(20);
        let best_key = pubkey(21);
        let last_key = pubkey(22);

        for (attempt, score, slot, key) in [
            (1, 100, 100, first_key),
            (2, 160, 200, best_key),
            (3, 140, 300, last_key),
        ] {
            let mut finished = run(attempt, score, slot);
            apply(
                &mut finished,
                &mut race,
                &mut player,
                &mut player_entry,
                &mut board,
                key,
                pubkey(10),
            )
            .unwrap();
        }

        assert_eq!(player.rating_points, 160);
        assert_eq!(player.verified_runs, 3);
        assert_eq!(player.best_score, 160);
        assert_eq!(player.last_settled_run, last_key);
        assert_eq!(player_entry.best_score, 160);
        assert_eq!(player_entry.best_run, best_key);
        assert_eq!(player_entry.settled_runs, 3);
        assert_eq!(race.settled_entries, 1);
        assert_eq!(board.entries[0].run, best_key);
        assert_eq!(board.entries[0].score, 160);
        assert!(board.entries[1..]
            .iter()
            .all(|entry| entry.player == Pubkey::default()));
    }

    #[test]
    fn equal_scores_keep_the_first_cup_best_and_add_no_rating() {
        let mut race = cup();
        let mut player = profile();
        let mut player_entry = entry();
        let mut board = leaderboard();
        let first_key = pubkey(20);
        let second_key = pubkey(21);

        for (attempt, slot, key) in [(1, 100, first_key), (2, 200, second_key)] {
            let mut finished = run(attempt, 100, slot);
            apply(
                &mut finished,
                &mut race,
                &mut player,
                &mut player_entry,
                &mut board,
                key,
                pubkey(10),
            )
            .unwrap();
        }

        assert_eq!(player.rating_points, 100);
        assert_eq!(player.verified_runs, 2);
        assert_eq!(player.last_settled_run, second_key);
        assert_eq!(player_entry.best_score, 100);
        assert_eq!(player_entry.best_run, first_key);
        assert_eq!(player_entry.settled_runs, 2);
        assert_eq!(race.settled_entries, 1);
        assert_eq!(board.entries[0].run, first_key);
    }

    #[test]
    fn cup_delta_is_independent_of_the_portable_global_best() {
        let mut player = profile();
        player.rating_points = 900;
        player.best_score = 500;
        let mut player_entry = entry();
        let mut race = cup();
        let mut board = leaderboard();
        let mut finished = run(1, 100, 100);

        apply(
            &mut finished,
            &mut race,
            &mut player,
            &mut player_entry,
            &mut board,
            pubkey(20),
            pubkey(10),
        )
        .unwrap();

        assert_eq!(player.rating_points, 1_000);
        assert_eq!(player.best_score, 500);
        assert_eq!(player_entry.best_score, 100);
    }

    #[test]
    fn settled_entries_counts_wallets_not_attempts() {
        let mut race = cup();
        let mut first_profile = profile();
        let mut first_entry = entry();
        let mut second_profile = profile();
        second_profile.wallet = pubkey(11);
        let mut second_entry = entry();
        second_entry.wallet = pubkey(11);
        let mut board = leaderboard();
        let mut first = run(1, 100, 100);
        let mut second = run(1, 90, 110);
        second.player = pubkey(11);

        apply(
            &mut first,
            &mut race,
            &mut first_profile,
            &mut first_entry,
            &mut board,
            pubkey(20),
            pubkey(10),
        )
        .unwrap();
        apply(
            &mut second,
            &mut race,
            &mut second_profile,
            &mut second_entry,
            &mut board,
            pubkey(21),
            pubkey(10),
        )
        .unwrap();

        assert_eq!(race.settled_entries, 2);
        assert_eq!(board.entries[0].player, pubkey(1));
        assert_eq!(board.entries[1].player, pubkey(11));
    }

    #[test]
    fn invalid_run_or_cup_state_rejects_without_partial_updates() {
        let cases: Vec<(RunState, CupState, u64, u16, u8, &str)> = vec![
            (
                RunState::Active,
                CupState::Open,
                100,
                MAX_TICKS,
                3,
                "InvalidRunState",
            ),
            (
                RunState::Delegated,
                CupState::Open,
                100,
                MAX_TICKS,
                3,
                "InvalidRunState",
            ),
            (
                RunState::Settled,
                CupState::Open,
                100,
                MAX_TICKS,
                3,
                "InvalidRunState",
            ),
            (
                RunState::Finalized,
                CupState::Closed,
                100,
                MAX_TICKS,
                3,
                "InvalidCupState",
            ),
            (
                RunState::Finalized,
                CupState::Open,
                0,
                MAX_TICKS,
                3,
                "InvalidRunState",
            ),
            (
                RunState::Finalized,
                CupState::Open,
                100,
                599,
                3,
                "InvalidRunState",
            ),
        ];

        for (state, cup_state, finalized_slot, next_tick, shields, expected) in cases {
            let mut finished = run(1, 100, 100);
            finished.state = state;
            finished.finalized_slot = finalized_slot;
            finished.next_tick = next_tick;
            finished.shields = shields;
            let mut race = cup();
            race.state = cup_state;
            let mut player = profile();
            let mut player_entry = entry();
            let mut board = leaderboard();

            assert_error_name(
                apply(
                    &mut finished,
                    &mut race,
                    &mut player,
                    &mut player_entry,
                    &mut board,
                    pubkey(20),
                    pubkey(10),
                ),
                expected,
            );
            assert_eq!(player.rating_points, 0);
            assert_eq!(player.verified_runs, 0);
            assert_eq!(player_entry.settled_runs, 0);
            assert_eq!(race.settled_entries, 0);
            assert!(board
                .entries
                .iter()
                .all(|entry| entry.player == Pubkey::default()));
        }
    }

    #[test]
    fn account_link_mismatches_reject_before_settlement() {
        let mut finished = run(1, 100, 100);
        let mut race = cup();
        let mut player = profile();
        let mut player_entry = entry();
        let mut board = leaderboard();

        player.wallet = pubkey(99);
        assert_error_name(
            apply(
                &mut finished,
                &mut race,
                &mut player,
                &mut player_entry,
                &mut board,
                pubkey(20),
                pubkey(10),
            ),
            "InvalidRunState",
        );
        player.wallet = pubkey(1);
        player_entry.cup = pubkey(99);
        assert_error_name(
            apply(
                &mut finished,
                &mut race,
                &mut player,
                &mut player_entry,
                &mut board,
                pubkey(20),
                pubkey(99),
            ),
            "InvalidRunState",
        );
    }

    #[test]
    fn leaderboard_uses_score_then_finalized_slot_then_run_address() {
        let mut board = leaderboard();
        let entries = [
            LeaderboardEntry {
                player: pubkey(1),
                run: pubkey(9),
                score: 100,
                finalized_slot: 20,
                claimed: false,
            },
            LeaderboardEntry {
                player: pubkey(2),
                run: pubkey(8),
                score: 100,
                finalized_slot: 10,
                claimed: false,
            },
            LeaderboardEntry {
                player: pubkey(3),
                run: pubkey(7),
                score: 100,
                finalized_slot: 10,
                claimed: false,
            },
            LeaderboardEntry {
                player: pubkey(4),
                run: pubkey(6),
                score: 200,
                finalized_slot: 30,
                claimed: false,
            },
        ];
        for entry in entries {
            insert(&mut board, entry);
        }

        let runs: Vec<Pubkey> = board.entries[..4].iter().map(|entry| entry.run).collect();
        assert_eq!(runs, vec![pubkey(6), pubkey(7), pubkey(8), pubkey(9)]);
        assert!(board.entries[4..]
            .iter()
            .all(|entry| entry.player == Pubkey::default()));
    }

    #[test]
    fn leaderboard_is_bounded_and_keeps_one_improving_row_per_wallet() {
        let mut board = leaderboard();
        for index in 1..=8u8 {
            insert(
                &mut board,
                LeaderboardEntry {
                    player: pubkey(index),
                    run: pubkey(index + 20),
                    score: u32::from(index) * 100,
                    finalized_slot: 100,
                    claimed: false,
                },
            );
        }
        assert_eq!(board.entries[7].player, pubkey(1));

        insert(
            &mut board,
            LeaderboardEntry {
                player: pubkey(9),
                run: pubkey(40),
                score: 50,
                finalized_slot: 90,
                claimed: false,
            },
        );
        assert!(board.entries.iter().all(|entry| entry.player != pubkey(9)));

        insert(
            &mut board,
            LeaderboardEntry {
                player: pubkey(9),
                run: pubkey(41),
                score: 150,
                finalized_slot: 90,
                claimed: false,
            },
        );
        assert_eq!(board.entries[7].player, pubkey(9));
        assert!(board.entries.iter().all(|entry| entry.player != pubkey(1)));

        board.entries[7].claimed = true;
        insert(
            &mut board,
            LeaderboardEntry {
                player: pubkey(9),
                run: pubkey(42),
                score: 140,
                finalized_slot: 80,
                claimed: false,
            },
        );
        assert_eq!(board.entries[7].run, pubkey(41));
        assert!(board.entries[7].claimed);

        insert(
            &mut board,
            LeaderboardEntry {
                player: pubkey(9),
                run: pubkey(43),
                score: 150,
                finalized_slot: 80,
                claimed: false,
            },
        );
        assert_eq!(board.entries[7].run, pubkey(43));
        assert!(board.entries[7].claimed);
        assert_eq!(
            board
                .entries
                .iter()
                .filter(|entry| entry.player == pubkey(9))
                .count(),
            1
        );
    }
}
