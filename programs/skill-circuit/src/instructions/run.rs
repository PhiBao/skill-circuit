use anchor_lang::prelude::*;
use session_keys::{SessionToken, ValidityChecker};

use crate::errors::SkillCircuitError;
use crate::game::{GameError, GameState, MAX_TICKS, RULES_VERSION};
use crate::state::{
    Course, CourseState, Cup, CupState, PlayerCupEntry, PlayerProfile, Run, RunState, MAX_ATTEMPTS,
};

pub const MAX_SESSION_VALIDITY_SECONDS: i64 = 60 * 60 * 24 * 7;

/// Validate every scope field before asking the pinned session-keys crate to
/// validate the PDA and expiry. The SDK check authenticates the token against
/// the session program; these checks bind it to this Run's player and program.
pub fn validate_session<'info>(
    session_token: &Account<'info, SessionToken>,
    session_signer: &Signer<'info>,
    authority: Pubkey,
) -> Result<()> {
    validate_session_fields(
        session_token,
        session_token.key(),
        session_signer.key(),
        authority,
        crate::ID,
        Clock::get()?.unix_timestamp,
    )?;

    let valid = session_token
        .validate(ValidityChecker {
            session_token: session_token.clone(),
            session_signer: session_signer.clone(),
            authority,
            target_program: crate::ID,
        })
        .map_err(|_| SkillCircuitError::InvalidSessionSigner)?;
    require!(valid, SkillCircuitError::InvalidSessionSigner);
    Ok(())
}

pub fn validate_session_fields(
    session_token: &SessionToken,
    session_token_key: Pubkey,
    session_signer: Pubkey,
    authority: Pubkey,
    target_program: Pubkey,
    now: i64,
) -> Result<()> {
    require_keys_eq!(
        session_token.authority,
        authority,
        SkillCircuitError::InvalidSessionSigner
    );
    require_keys_eq!(
        session_token.target_program,
        target_program,
        SkillCircuitError::InvalidSessionSigner
    );
    require_keys_eq!(
        session_token.session_signer,
        session_signer,
        SkillCircuitError::InvalidSessionSigner
    );
    require!(
        now < session_token.valid_until,
        SkillCircuitError::InvalidSessionSigner
    );
    require!(
        session_token.valid_until <= now + MAX_SESSION_VALIDITY_SECONDS,
        SkillCircuitError::InvalidSessionSigner
    );

    let seeds = &[
        SessionToken::SEED_PREFIX.as_bytes(),
        target_program.as_ref(),
        session_signer.as_ref(),
        authority.as_ref(),
    ];
    let (expected_token, _) = Pubkey::find_program_address(seeds, &session_keys::id());
    require_keys_eq!(
        expected_token,
        session_token_key,
        SkillCircuitError::InvalidSessionSigner
    );
    Ok(())
}

pub fn authorize_run_signer<'info>(
    run: &Run,
    session_token: Option<&Account<'info, SessionToken>>,
    signer: &Signer<'info>,
) -> Result<()> {
    if signer.key() == run.player {
        return Ok(());
    }

    let session_token = session_token.ok_or(SkillCircuitError::InvalidSessionSigner)?;
    require_keys_eq!(
        run.session_key,
        signer.key(),
        SkillCircuitError::InvalidSessionSigner
    );
    require_keys_eq!(
        run.session_token,
        session_token.key(),
        SkillCircuitError::InvalidSessionSigner
    );
    validate_session(session_token, signer, run.player)
}

/// Load a delegated Run without allowing Anchor to serialize it after the
/// commit-and-undelegate CPI transfers ownership back to this program.
pub fn read_run(run_info: &UncheckedAccount<'_>) -> Result<Run> {
    require_keys_eq!(
        *run_info.owner,
        crate::ID,
        SkillCircuitError::InvalidRunState
    );
    let data = run_info.try_borrow_data()?;
    require!(
        data.len() >= 8 + Run::INIT_SPACE && &data[..8] == Run::DISCRIMINATOR,
        SkillCircuitError::InvalidRunState
    );
    let run = Run::deserialize(&mut &data[8..])?;
    validate_run_pda(&run, run_info.key())?;
    Ok(run)
}

pub fn validate_run_pda(run: &Run, run_key: Pubkey) -> Result<()> {
    let (expected, _) = crate::state::run_pda(
        &crate::ID,
        &run.cup,
        &run.player,
        run.attempt,
    );
    require_keys_eq!(expected, run_key, SkillCircuitError::InvalidRunState);
    Ok(())
}

pub fn game_state_from_run(run: &Run) -> Result<GameState> {
    require_eq!(
        run.rules_version,
        RULES_VERSION,
        SkillCircuitError::InvalidRunState
    );
    require!(run.next_tick <= MAX_TICKS, SkillCircuitError::InvalidRunState);
    require!(run.lane <= 2, SkillCircuitError::InvalidRunState);
    require!(run.shields <= 3, SkillCircuitError::InvalidRunState);

    Ok(GameState {
        lane: run.lane,
        shields: run.shields,
        score: run.score,
        tick: run.next_tick,
        orbs: run.orbs,
        collisions: run.collisions,
        invulnerable_until: run.invulnerable_until,
        next_batch: run.next_batch,
        checkpoint: run.checkpoint,
        finished: run.next_tick == MAX_TICKS || run.shields == 0,
    })
}

fn copy_game_state(run: &mut Run, game: &GameState) {
    run.next_tick = game.tick;
    run.next_batch = game.next_batch;
    run.lane = game.lane;
    run.shields = game.shields;
    run.invulnerable_until = game.invulnerable_until;
    run.score = game.score;
    run.orbs = game.orbs;
    run.collisions = game.collisions;
    run.checkpoint = game.checkpoint;
}

/// The Rust deterministic engine is the sole authority for accepted gameplay.
/// Work on a copy so a rejected batch cannot leave partially advanced state.
pub fn advance_run_batch(run: &mut Run, batch_index: u16, actions: &[u8]) -> Result<()> {
    require!(
        run.state == RunState::Delegated,
        SkillCircuitError::InvalidRunState
    );
    let mut game = game_state_from_run(run)?;
    game.advance_batch(run.course_seed, batch_index, actions)
        .map_err(|error| match error {
            GameError::InvalidAction => SkillCircuitError::InvalidAction,
            GameError::InvalidBatchLength => SkillCircuitError::InvalidBatchLength,
            GameError::WrongBatchIndex => SkillCircuitError::WrongBatchIndex,
            GameError::RunFinished => SkillCircuitError::RunFinished,
        })?;
    copy_game_state(run, &game);
    Ok(())
}

/// Finalization is a one-way state transition. The caller must only reach the
/// commit-and-undelegate CPI after this succeeds, so a retry cannot schedule a
/// second undelegation for the same Run.
pub fn finalize_state(run: &mut Run, slot: u64) -> Result<()> {
    require!(
        run.state == RunState::Delegated,
        SkillCircuitError::InvalidRunState
    );
    require_eq!(run.finalized_slot, 0, SkillCircuitError::InvalidRunState);
    require!(
        run.next_tick == MAX_TICKS || run.shields == 0,
        SkillCircuitError::RunNotFinished
    );
    run.state = RunState::Finalized;
    run.finalized_slot = slot;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn start(
    entry: &mut PlayerCupEntry,
    run: &mut Run,
    profile: &PlayerProfile,
    cup: &Cup,
    course: &Course,
    wallet: Pubkey,
    cup_key: Pubkey,
    attempt: u8,
    session_key: Pubkey,
    session_token: Pubkey,
    now: i64,
    slot: u64,
    entry_bump: u8,
    run_bump: u8,
) -> Result<()> {
    require!(
        cup.state == CupState::Open,
        SkillCircuitError::InvalidCupState
    );
    require!(now < cup.ends_at, SkillCircuitError::CupEnded);
    require!(
        course.state == CourseState::Seeded,
        SkillCircuitError::InvalidCourseState
    );
    require_keys_eq!(course.cup, cup_key, SkillCircuitError::InvalidCourseState);
    require!(
        profile.rating_points >= cup.min_rating_points,
        SkillCircuitError::RatingTooLow
    );

    if entry.wallet == Pubkey::default() {
        entry.wallet = wallet;
        entry.cup = cup_key;
        entry.attempts = 0;
        entry.best_run = Pubkey::default();
        entry.best_score = 0;
        entry.settled_runs = 0;
        entry.bump = entry_bump;
    } else {
        require_keys_eq!(entry.wallet, wallet, SkillCircuitError::Unauthorized);
        require_keys_eq!(entry.cup, cup_key, SkillCircuitError::InvalidCupState);
    }

    require!(
        entry.attempts < MAX_ATTEMPTS,
        SkillCircuitError::AttemptLimitReached
    );
    let next_attempt = entry
        .attempts
        .checked_add(1)
        .ok_or(SkillCircuitError::AttemptLimitReached)?;
    require!(attempt == next_attempt, SkillCircuitError::InvalidRunState);

    let game = GameState::new(course.seed);
    *run = Run {
        player: wallet,
        cup: cup_key,
        course_seed: course.seed,
        attempt,
        state: RunState::Active,
        session_key,
        session_token,
        next_tick: game.tick,
        next_batch: game.next_batch,
        lane: game.lane,
        shields: game.shields,
        invulnerable_until: game.invulnerable_until,
        score: game.score,
        orbs: game.orbs,
        collisions: game.collisions,
        checkpoint: game.checkpoint,
        started_slot: slot,
        finalized_slot: 0,
        rules_version: RULES_VERSION,
        bump: run_bump,
    };
    entry.attempts = next_attempt;
    Ok(())
}

pub fn mark_delegated(run: &mut Run) -> Result<()> {
    require!(
        run.state == RunState::Active,
        SkillCircuitError::InvalidRunState
    );
    run.state = RunState::Delegated;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::TICKS_PER_BATCH;
    use crate::state::{CONFIG_SEED, CUP_SEED, ENTRY_SEED, PROFILE_SEED, RUN_SEED};

    fn pubkey(byte: u8) -> Pubkey {
        Pubkey::new_from_array([byte; 32])
    }

    fn entry() -> PlayerCupEntry {
        PlayerCupEntry {
            wallet: Pubkey::default(),
            cup: Pubkey::default(),
            attempts: 0,
            best_run: Pubkey::default(),
            best_score: 0,
            settled_runs: 0,
            bump: 0,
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
            bump: 0,
        }
    }

    fn cup() -> Cup {
        Cup {
            sponsor: pubkey(2),
            nonce: 0,
            title_hash: [0; 32],
            prize_total: 1_000_000,
            prize_first: 500_000,
            prize_second: 300_000,
            prize_third: 200_000,
            starts_at: 100,
            ends_at: 200,
            claim_deadline: 300,
            min_rating_points: 0,
            settled_entries: 0,
            state: CupState::Open,
            bump: 0,
        }
    }

    fn course(cup_key: Pubkey) -> Course {
        Course {
            cup: cup_key,
            state: CourseState::Seeded,
            seed: 42,
            seed_slot: 50,
            vrf_request: pubkey(3),
            bump: 0,
        }
    }

    fn empty_run() -> Run {
        Run {
            player: Pubkey::default(),
            cup: Pubkey::default(),
            course_seed: 0,
            attempt: 0,
            state: RunState::Active,
            session_key: Pubkey::default(),
            session_token: Pubkey::default(),
            next_tick: 0,
            next_batch: 0,
            lane: 0,
            shields: 0,
            invulnerable_until: 0,
            score: 0,
            orbs: 0,
            collisions: 0,
            checkpoint: [0; 32],
            started_slot: 0,
            finalized_slot: 0,
            rules_version: 0,
            bump: 0,
        }
    }

    fn active_run() -> Run {
        let game = GameState::new(42);
        Run {
            player: pubkey(1),
            cup: pubkey(4),
            course_seed: 42,
            attempt: 1,
            state: RunState::Delegated,
            session_key: pubkey(5),
            session_token: pubkey(6),
            next_tick: game.tick,
            next_batch: game.next_batch,
            lane: game.lane,
            shields: game.shields,
            invulnerable_until: game.invulnerable_until,
            score: game.score,
            orbs: game.orbs,
            collisions: game.collisions,
            checkpoint: game.checkpoint,
            started_slot: 10,
            finalized_slot: 0,
            rules_version: RULES_VERSION,
            bump: 0,
        }
    }

    fn assert_error_name<T: std::fmt::Debug>(result: Result<T>, expected: &str) {
        match result.unwrap_err() {
            Error::AnchorError(error) => assert_eq!(error.error_name, expected),
            other => panic!("expected Anchor error {expected}, got {other:?}"),
        }
    }

    #[test]
    fn start_initializes_entry_and_run_from_the_seeded_course() {
        let wallet = pubkey(1);
        let cup_key = pubkey(4);
        let session_key = pubkey(5);
        let session_token = pubkey(6);
        let mut entry = entry();
        let mut run = empty_run();
        let mut player = profile();
        player.rating_points = 10;
        let mut race = cup();
        race.min_rating_points = 10;

        start(
            &mut entry,
            &mut run,
            &player,
            &race,
            &course(cup_key),
            wallet,
            cup_key,
            1,
            session_key,
            session_token,
            150,
            75,
            7,
            8,
        )
        .unwrap();

        assert_eq!(entry.wallet, wallet);
        assert_eq!(entry.cup, cup_key);
        assert_eq!(entry.attempts, 1);
        assert_eq!(entry.bump, 7);
        assert_eq!(run.player, wallet);
        assert_eq!(run.course_seed, 42);
        assert_eq!(run.attempt, 1);
        assert_eq!(run.state, RunState::Active);
        assert_eq!(run.session_key, session_key);
        assert_eq!(run.session_token, session_token);
        assert_eq!(run.next_tick, 0);
        assert_eq!(run.next_batch, 0);
        assert_eq!(run.lane, 1);
        assert_eq!(run.shields, 3);
        assert_eq!(run.checkpoint, GameState::new(42).checkpoint);
        assert_eq!(run.started_slot, 75);
        assert_eq!(run.rules_version, RULES_VERSION);
        assert_eq!(run.bump, 8);
    }

    #[test]
    fn start_enforces_rating_cup_course_and_attempt_rules() {
        let wallet = pubkey(1);
        let cup_key = pubkey(4);
        let mut player = profile();
        let mut race = cup();
        race.min_rating_points = 1;
        let mut seeded = course(cup_key);

        assert_error_name(
            start(
                &mut entry(),
                &mut empty_run(),
                &player,
                &race,
                &seeded,
                wallet,
                cup_key,
                1,
                pubkey(5),
                pubkey(6),
                150,
                75,
                1,
                1,
            ),
            "RatingTooLow",
        );
        player.rating_points = 1;

        race.ends_at = 150;
        assert_error_name(
            start(
                &mut entry(),
                &mut empty_run(),
                &player,
                &race,
                &seeded,
                wallet,
                cup_key,
                1,
                pubkey(5),
                pubkey(6),
                150,
                75,
                1,
                1,
            ),
            "CupEnded",
        );
        race.ends_at = 200;

        seeded.state = CourseState::Pending;
        assert_error_name(
            start(
                &mut entry(),
                &mut empty_run(),
                &player,
                &race,
                &seeded,
                wallet,
                cup_key,
                1,
                pubkey(5),
                pubkey(6),
                150,
                75,
                1,
                1,
            ),
            "InvalidCourseState",
        );
        seeded.state = CourseState::Seeded;

        let mut existing = entry();
        existing.wallet = wallet;
        existing.cup = cup_key;
        existing.attempts = 2;
        assert_error_name(
            start(
                &mut existing,
                &mut empty_run(),
                &player,
                &race,
                &seeded,
                wallet,
                cup_key,
                1,
                pubkey(5),
                pubkey(6),
                150,
                75,
                1,
                1,
            ),
            "InvalidRunState",
        );
        existing.attempts = MAX_ATTEMPTS;
        assert_error_name(
            start(
                &mut existing,
                &mut empty_run(),
                &player,
                &race,
                &seeded,
                wallet,
                cup_key,
                4,
                pubkey(5),
                pubkey(6),
                150,
                75,
                1,
                1,
            ),
            "AttemptLimitReached",
        );
    }

    #[test]
    fn session_scope_is_bound_to_program_player_signer_and_expiry() {
        let authority = pubkey(1);
        let signer = pubkey(2);
        let token_key = Pubkey::find_program_address(
            &[
                SessionToken::SEED_PREFIX.as_bytes(),
                crate::ID.as_ref(),
                signer.as_ref(),
                authority.as_ref(),
            ],
            &session_keys::id(),
        )
        .0;
        let token = SessionToken {
            authority,
            target_program: crate::ID,
            session_signer: signer,
            valid_until: 1_000,
        };

        validate_session_fields(&token, token_key, signer, authority, crate::ID, 999).unwrap();
        assert_error_name(
            validate_session_fields(&token, token_key, signer, authority, crate::ID, 1_000),
            "InvalidSessionSigner",
        );
        assert_error_name(
            validate_session_fields(&token, token_key, pubkey(3), authority, crate::ID, 999),
            "InvalidSessionSigner",
        );
        assert_error_name(
            validate_session_fields(&token, token_key, signer, pubkey(3), crate::ID, 999),
            "InvalidSessionSigner",
        );
    }

    #[test]
    fn only_an_active_run_can_be_marked_delegated_once() {
        let mut run = empty_run();
        mark_delegated(&mut run).unwrap();
        assert_eq!(run.state, RunState::Delegated);
        assert_error_name(mark_delegated(&mut run), "InvalidRunState");
    }

    #[test]
    fn batch_advance_matches_rust_engine_and_requires_strict_order() {
        let mut run = active_run();
        let actions = [0, 1, 2, 2, 1, 0, 0, 2, 1, 0];
        let mut expected = GameState::new(run.course_seed);
        expected.advance_batch(run.course_seed, 0, &actions).unwrap();

        advance_run_batch(&mut run, 0, &actions).unwrap();
        assert_eq!(run.next_batch, 1);
        assert_eq!(run.next_tick, expected.tick);
        assert_eq!(run.score, expected.score);
        assert_eq!(run.lane, expected.lane);
        assert_eq!(run.shields, expected.shields);
        assert_eq!(run.orbs, expected.orbs);
        assert_eq!(run.collisions, expected.collisions);
        assert_eq!(run.invulnerable_until, expected.invulnerable_until);
        assert_eq!(run.checkpoint, expected.checkpoint);

        assert_error_name(advance_run_batch(&mut run, 0, &actions), "WrongBatchIndex");
        assert_error_name(advance_run_batch(&mut run, 2, &actions), "WrongBatchIndex");
    }

    #[test]
    fn rejected_batches_do_not_partially_advance_the_run() {
        let cases: Vec<(u16, Vec<u8>, &str)> = vec![
            (0, vec![], "InvalidBatchLength"),
            (0, vec![0; TICKS_PER_BATCH as usize + 1], "InvalidBatchLength"),
            (0, vec![0, 1, 3], "InvalidAction"),
        ];
        for (batch_index, actions, expected_error) in cases {
            let mut run = active_run();
            let checkpoint = run.checkpoint;
            assert_error_name(
                advance_run_batch(&mut run, batch_index, &actions),
                expected_error,
            );
            assert_eq!(run.checkpoint, checkpoint);
            assert_eq!(run.next_batch, 0);
            assert_eq!(run.next_tick, 0);
            assert_eq!(run.score, 0);
            assert_eq!(run.lane, 1);
        }
    }

    #[test]
    fn finalization_requires_a_terminal_run_and_is_exactly_once() {
        let mut unfinished = active_run();
        assert_error_name(finalize_state(&mut unfinished, 100), "RunNotFinished");
        assert_eq!(unfinished.state, RunState::Delegated);
        assert_eq!(unfinished.finalized_slot, 0);

        let mut finished = active_run();
        finished.course_seed = 0;
        finished.checkpoint = GameState::new(0).checkpoint;
        let mut batch_index = 0;
        while finished.shields > 0 {
            advance_run_batch(&mut finished, batch_index, &[1; TICKS_PER_BATCH as usize]).unwrap();
            batch_index += 1;
        }
        assert_eq!(finished.next_tick, 59);
        assert_eq!(finished.next_batch, 6);

        finalize_state(&mut finished, 123).unwrap();
        assert_eq!(finished.state, RunState::Finalized);
        assert_eq!(finished.finalized_slot, 123);
        assert_error_name(finalize_state(&mut finished, 124), "InvalidRunState");
        assert_error_name(advance_run_batch(&mut finished, 6, &[0]), "InvalidRunState");
    }

    #[test]
    fn pda_seeds_cover_entry_run_profile_cup_and_config() {
        let program = crate::ID;
        let wallet = pubkey(1);
        let sponsor = pubkey(2);
        let cup_key = Pubkey::find_program_address(
            &[CUP_SEED, sponsor.as_ref(), &0u64.to_le_bytes()],
            &program,
        )
        .0;
        assert_eq!(
            Pubkey::find_program_address(&[CONFIG_SEED], &program).0,
            crate::state::config_pda(&program).0
        );
        assert_eq!(
            Pubkey::find_program_address(&[PROFILE_SEED, wallet.as_ref()], &program).0,
            crate::state::profile_pda(&program, &wallet).0
        );
        assert_eq!(
            Pubkey::find_program_address(
                &[ENTRY_SEED, cup_key.as_ref(), wallet.as_ref()],
                &program
            )
            .0,
            crate::state::entry_pda(&program, &cup_key, &wallet).0
        );
        assert_eq!(
            Pubkey::find_program_address(
                &[RUN_SEED, cup_key.as_ref(), wallet.as_ref(), &[1u8]],
                &program,
            )
            .0,
            crate::state::run_pda(&program, &cup_key, &wallet, 1).0
        );
    }
}
