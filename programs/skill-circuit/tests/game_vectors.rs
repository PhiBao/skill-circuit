use skill_circuit::game::{GameError, GameState, MAX_TICKS, TICKS_PER_BATCH};
use std::str::FromStr;

fn hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        output.push(DIGITS[(byte >> 4) as usize] as char);
        output.push(DIGITS[(byte & 0x0f) as usize] as char);
    }
    output
}

#[test]
fn game_vectors_match_expected_state() {
    let raw = include_str!("../../../test-vectors/signal-run-v1.json");
    let fixture: serde_json::Value = serde_json::from_str(raw).expect("valid vectors");
    let vectors = fixture["vectors"].as_array().expect("vectors array");

    for vector in vectors {
        let name = vector["name"].as_str().expect("vector name");
        let seed = u64::from_str(vector["seed"].as_str().expect("seed string"))
            .expect("seed fits u64");
        let actions: Vec<u8> = vector["actions"]
            .as_array()
            .expect("actions array")
            .iter()
            .map(|action| action.as_u64().expect("action integer") as u8)
            .collect();

        let mut state = GameState::new(seed);
        for (batch_index, batch) in actions.chunks(TICKS_PER_BATCH as usize).enumerate() {
            state
                .advance_batch(seed, batch_index as u16, batch)
                .unwrap_or_else(|error| panic!("{name}: batch {batch_index} failed: {error:?}"));
            if state.finished {
                break;
            }
        }

        let expected = &vector["expected"];
        assert_eq!(state.score, expected["score"].as_u64().unwrap() as u32, "{name}: score");
        assert_eq!(state.lane, expected["lane"].as_u64().unwrap() as u8, "{name}: lane");
        assert_eq!(state.shields, expected["shields"].as_u64().unwrap() as u8, "{name}: shields");
        assert_eq!(state.tick, expected["tick"].as_u64().unwrap() as u16, "{name}: tick");
        assert_eq!(state.orbs, expected["orbs"].as_u64().unwrap() as u32, "{name}: orbs");
        assert_eq!(state.collisions, expected["collisions"].as_u64().unwrap() as u32, "{name}: collisions");
        assert_eq!(hex(&state.checkpoint), expected["checkpoint"].as_str().unwrap(), "{name}: checkpoint");
        assert!(state.tick <= MAX_TICKS, "{name}: tick bound");
    }
}

#[test]
fn invalid_batch_index_is_rejected() {
    let mut state = GameState::new(0);
    assert_eq!(
        state.advance_batch(0, 1, &[0]),
        Err(GameError::WrongBatchIndex)
    );
}
