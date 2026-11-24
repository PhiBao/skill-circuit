use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::Instruction;
use ephemeral_rollups_sdk::vrf::{
    consts::{program_identity_pubkey, scoped_vrf_identity_const},
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use sha2::{Digest, Sha256};

use crate::errors::SkillCircuitError;
use crate::state::{Course, CourseState};

const REQUEST_DOMAIN: &[u8] = b"skill-circuit:course-vrf:v1";

/// PDA this program signs the base-layer VRF request with.
pub(crate) const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

/// Scoped PDA the VRF program signs the authenticated callback with.
pub(crate) const SCOPED_VRF_IDENTITY: Pubkey =
    Pubkey::new_from_array(scoped_vrf_identity_const(&crate::ID).0);

pub fn create(course: &mut Course, cup: Pubkey, bump: u8) {
    course.cup = cup;
    course.state = CourseState::Pending;
    course.seed = 0;
    course.seed_slot = 0;
    course.vrf_request = Pubkey::default();
    course.bump = bump;
}

pub fn request_reference(program_id: &Pubkey, course: &Pubkey, request_slot: u64) -> Pubkey {
    let mut hasher = Sha256::new();
    hasher.update(REQUEST_DOMAIN);
    hasher.update(program_id.as_ref());
    hasher.update(course.as_ref());
    hasher.update(request_slot.to_le_bytes());
    Pubkey::new_from_array(hasher.finalize().into())
}

pub fn mark_requested(course: &mut Course, request_reference: Pubkey) -> Result<()> {
    require!(
        course.state == CourseState::Pending && course.vrf_request == Pubkey::default(),
        SkillCircuitError::InvalidCourseState
    );
    course.vrf_request = request_reference;
    Ok(())
}

pub fn build_request_ix(
    payer: Pubkey,
    oracle_queue: Pubkey,
    cup: Pubkey,
    course: Pubkey,
    request_reference: Pubkey,
) -> Instruction {
    let mut callback_args = Vec::with_capacity(64);
    callback_args.extend_from_slice(cup.as_ref());
    callback_args.extend_from_slice(request_reference.as_ref());

    let params = RequestRandomnessParams {
        payer,
        oracle_queue,
        callback_program_id: crate::ID,
        callback_discriminator: crate::instruction::VrfCallback::DISCRIMINATOR.to_vec(),
        accounts_metas: Some(vec![
            SerializableAccountMeta {
                pubkey: cup,
                is_signer: false,
                is_writable: false,
            },
            SerializableAccountMeta {
                pubkey: course,
                is_signer: false,
                is_writable: true,
            },
        ]),
        caller_seed: request_reference.to_bytes(),
        callback_args: Some(callback_args),
    };

    create_request_randomness_ix_const(params, PROGRAM_IDENTITY)
}

pub fn apply_callback(
    course: &mut Course,
    vrf_identity: Pubkey,
    cup: Pubkey,
    request_reference: Pubkey,
    randomness: [u8; 32],
    seed_slot: u64,
) -> Result<()> {
    require!(
        course.state == CourseState::Pending,
        SkillCircuitError::InvalidCourseState
    );
    require!(
        vrf_identity == SCOPED_VRF_IDENTITY,
        SkillCircuitError::InvalidVrfCallback
    );
    require!(
        course.cup == cup
            && course.vrf_request != Pubkey::default()
            && course.vrf_request == request_reference,
        SkillCircuitError::InvalidVrfCallback
    );

    course.seed = u64::from_le_bytes(randomness[..8].try_into().unwrap());
    course.seed_slot = seed_slot;
    course.state = CourseState::Seeded;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ephemeral_rollups_sdk::vrf;
    use ephemeral_rollups_sdk::vrf::{
        compat::borsh::BorshDeserialize,
        consts::{IDENTITY, VRF_PROGRAM_ID},
        types::RequestRandomness,
    };

    fn pending_course(cup: Pubkey) -> Course {
        let request = Pubkey::new_from_array([9; 32]);
        let mut course = Course {
            cup,
            state: CourseState::Pending,
            seed: 0,
            seed_slot: 0,
            vrf_request: Pubkey::default(),
            bump: 1,
        };
        mark_requested(&mut course, request).unwrap();
        course
    }

    fn assert_error_name<T: std::fmt::Debug>(result: Result<T>, expected: &str) {
        match result.unwrap_err() {
            Error::AnchorError(error) => assert_eq!(error.error_name, expected),
            other => panic!("expected Anchor error {expected}, got {other:?}"),
        }
    }

    #[test]
    fn request_instruction_uses_the_configured_queue_and_scoped_callback_flow() {
        let payer = Pubkey::new_from_array([1; 32]);
        let queue = Pubkey::new_from_array([2; 32]);
        let cup = Pubkey::new_from_array([3; 32]);
        let course = Pubkey::new_from_array([4; 32]);
        let request = Pubkey::new_from_array([5; 32]);

        let ix = build_request_ix(payer, queue, cup, course, request);

        assert_eq!(ix.program_id, VRF_PROGRAM_ID);
        // The const builder selects regular priority; #[vrf] promotes this to
        // scoped high-priority (discriminator 11) when it invokes the request.
        assert_eq!(ix.data[0], 10);
        assert_eq!(ix.accounts.len(), 5);
        assert_eq!(ix.accounts[0].pubkey, payer);
        assert!(ix.accounts[0].is_signer && ix.accounts[0].is_writable);
        assert_eq!(ix.accounts[1].pubkey, PROGRAM_IDENTITY);
        assert!(ix.accounts[1].is_signer && !ix.accounts[1].is_writable);
        assert_ne!(PROGRAM_IDENTITY, SCOPED_VRF_IDENTITY);
        assert_eq!(ix.accounts[2].pubkey, queue);
        assert!(!ix.accounts[2].is_signer && ix.accounts[2].is_writable);
        assert_eq!(ix.accounts[3].pubkey, anchor_lang::system_program::ID);
        assert_eq!(ix.accounts[4].pubkey, vrf::compat::slot_hashes::ID);

        let params = RequestRandomness::try_from_slice(&ix.data[8..]).unwrap();
        assert_eq!(params.callback_program_id, crate::ID);
        assert_eq!(
            params.callback_discriminator,
            crate::instruction::VrfCallback::DISCRIMINATOR
        );
        assert_eq!(params.caller_seed, request.to_bytes());
        assert_eq!(
            params.callback_accounts_metas,
            vec![
                SerializableAccountMeta {
                    pubkey: cup,
                    is_signer: false,
                    is_writable: false,
                },
                SerializableAccountMeta {
                    pubkey: course,
                    is_signer: false,
                    is_writable: true,
                },
            ]
        );
        let mut expected_args = Vec::new();
        expected_args.extend_from_slice(cup.as_ref());
        expected_args.extend_from_slice(request.as_ref());
        assert_eq!(params.callback_args, expected_args);
    }

    #[test]
    fn request_reference_is_deterministic_and_slot_scoped() {
        let course = Pubkey::new_from_array([7; 32]);
        let first = request_reference(&crate::ID, &course, 100);
        assert_eq!(first, request_reference(&crate::ID, &course, 100));
        assert_ne!(first, request_reference(&crate::ID, &course, 101));
        assert_ne!(
            first,
            request_reference(&Pubkey::new_from_array([8; 32]), &course, 100)
        );
    }

    #[test]
    fn scoped_identity_is_bound_to_this_callback_program() {
        let (expected, _) =
            Pubkey::find_program_address(&[IDENTITY, crate::ID.as_ref()], &VRF_PROGRAM_ID);
        assert_eq!(SCOPED_VRF_IDENTITY, expected);
    }

    #[test]
    fn request_cannot_replace_an_existing_reference() {
        let cup = Pubkey::new_from_array([3; 32]);
        let mut course = pending_course(cup);
        let original = course.vrf_request;

        assert_error_name(
            mark_requested(&mut course, Pubkey::new_from_array([6; 32])),
            "InvalidCourseState",
        );
        assert_eq!(course.vrf_request, original);
    }

    #[test]
    fn callback_rejects_a_spoofed_identity_without_seeding() {
        let cup = Pubkey::new_from_array([3; 32]);
        let mut course = pending_course(cup);
        let request = course.vrf_request;

        assert_error_name(
            apply_callback(
                &mut course,
                Pubkey::new_from_array([11; 32]),
                cup,
                request,
                [42; 32],
                200,
            ),
            "InvalidVrfCallback",
        );
        assert_eq!(course.state, CourseState::Pending);
        assert_eq!(course.seed, 0);
        assert_eq!(course.seed_slot, 0);
    }

    #[test]
    fn callback_rejects_wrong_cup_and_stale_request() {
        let cup = Pubkey::new_from_array([3; 32]);
        let mut course = pending_course(cup);
        let request = course.vrf_request;

        assert_error_name(
            apply_callback(
                &mut course,
                SCOPED_VRF_IDENTITY,
                Pubkey::new_from_array([12; 32]),
                request,
                [42; 32],
                200,
            ),
            "InvalidVrfCallback",
        );
        assert_error_name(
            apply_callback(
                &mut course,
                SCOPED_VRF_IDENTITY,
                cup,
                Pubkey::new_from_array([13; 32]),
                [42; 32],
                200,
            ),
            "InvalidVrfCallback",
        );
        assert_eq!(course.state, CourseState::Pending);
        assert_eq!(course.seed, 0);
    }

    #[test]
    fn authenticated_callback_seeds_once_and_replay_cannot_change_it() {
        let cup = Pubkey::new_from_array([3; 32]);
        let mut course = pending_course(cup);
        let request = course.vrf_request;
        let randomness = [42; 32];

        apply_callback(
            &mut course,
            SCOPED_VRF_IDENTITY,
            cup,
            request,
            randomness,
            200,
        )
        .unwrap();

        assert_eq!(course.state, CourseState::Seeded);
        assert_eq!(
            course.seed,
            u64::from_le_bytes(randomness[..8].try_into().unwrap())
        );
        assert_eq!(course.seed_slot, 200);
        let seed = course.seed;
        let seed_slot = course.seed_slot;

        assert_error_name(
            apply_callback(
                &mut course,
                SCOPED_VRF_IDENTITY,
                cup,
                request,
                [99; 32],
                201,
            ),
            "InvalidCourseState",
        );
        assert_eq!(course.seed, seed);
        assert_eq!(course.seed_slot, seed_slot);
    }
}
