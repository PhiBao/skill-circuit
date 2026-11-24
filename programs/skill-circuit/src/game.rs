use sha2::{Digest, Sha256};

pub const RULES_VERSION: u8 = 1;
pub const MAX_TICKS: u16 = 600;
pub const TICKS_PER_BATCH: u16 = 10;
pub const EVENT_EVERY_TICKS: u16 = 6;
pub const INVULNERABILITY_TICKS: u16 = 20;

const MASK: u64 = u64::MAX;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct CourseEvent {
    pub obstacle_mask: u8,
    pub orb_lane: u8,
}

impl CourseEvent {
    pub fn has_obstacle(&self, lane: u8) -> bool {
        self.obstacle_mask & (1 << lane) != 0
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct GameState {
    pub lane: u8,
    pub shields: u8,
    pub score: u32,
    pub tick: u16,
    pub orbs: u32,
    pub collisions: u32,
    pub invulnerable_until: u16,
    pub next_batch: u16,
    pub checkpoint: [u8; 32],
    pub finished: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum GameError {
    InvalidAction,
    InvalidBatchLength,
    WrongBatchIndex,
    RunFinished,
}

impl GameState {
    pub fn new(seed: u64) -> Self {
        let mut hasher = Sha256::new();
        hasher.update(b"SKILL_CIRCUIT_V1");
        hasher.update(seed.to_le_bytes());
        let checkpoint = hasher.finalize().into();

        Self {
            lane: 1,
            shields: 3,
            score: 0,
            tick: 0,
            orbs: 0,
            collisions: 0,
            invulnerable_until: 0,
            next_batch: 0,
            checkpoint,
            finished: false,
        }
    }

    pub fn advance_batch(
        &mut self,
        seed: u64,
        batch_index: u16,
        actions: &[u8],
    ) -> Result<(), GameError> {
        if self.finished {
            return Err(GameError::RunFinished);
        }
        if batch_index != self.next_batch {
            return Err(GameError::WrongBatchIndex);
        }
        if actions.is_empty() || actions.len() > TICKS_PER_BATCH as usize {
            return Err(GameError::InvalidBatchLength);
        }

        let mut consumed = 0usize;
        for &action in actions {
            self.advance_tick(seed, action)?;
            consumed += 1;
            if self.finished {
                break;
            }
        }

        let mut hasher = Sha256::new();
        hasher.update(self.checkpoint);
        hasher.update((batch_index as u32).to_le_bytes());
        hasher.update(&actions[..consumed]);
        hasher.update(self.score.to_le_bytes());
        hasher.update([self.lane]);
        hasher.update((self.tick as u32).to_le_bytes());
        self.checkpoint = hasher.finalize().into();
        self.next_batch += 1;
        Ok(())
    }

    pub fn advance_tick(&mut self, seed: u64, action: u8) -> Result<(), GameError> {
        if self.finished {
            return Err(GameError::RunFinished);
        }
        if action > 2 {
            return Err(GameError::InvalidAction);
        }

        match action {
            1 => self.lane = self.lane.saturating_sub(1),
            2 => self.lane = (self.lane + 1).min(2),
            _ => {}
        }

        let tick = self.tick;
        let mut collided = false;
        if (tick + 1) % EVENT_EVERY_TICKS == 0 {
            let event = course_event(seed, tick / EVENT_EVERY_TICKS);
            if event.has_obstacle(self.lane) && tick >= self.invulnerable_until {
                collided = true;
                self.collisions += 1;
                self.shields -= 1;
                self.invulnerable_until = tick + INVULNERABILITY_TICKS;
                if self.shields == 0 {
                    self.finished = true;
                    return Ok(());
                }
            }
        }

        if !collided {
            self.score += 1;
            if (tick + 1) % EVENT_EVERY_TICKS == 0 {
                let event = course_event(seed, tick / EVENT_EVERY_TICKS);
                if event.orb_lane == self.lane {
                    self.score += 25;
                    self.orbs += 1;
                }
            }
        }

        self.tick += 1;
        if self.tick == MAX_TICKS {
            self.finished = true;
        }
        Ok(())
    }
}

pub fn course_event(seed: u64, spawn_index: u16) -> CourseEvent {
    let value = splitmix64(seed ^ spawn_index as u64);
    let obstacle_mask = match value % 5 {
        0 => 0b001,
        1 => 0b010,
        2 => 0b100,
        3 => 0b011,
        _ => 0b110,
    };
    let mut orb_lane = ((value >> 8) % 3) as u8;
    while obstacle_mask & (1 << orb_lane) != 0 {
        orb_lane = (orb_lane + 1) % 3;
    }
    CourseEvent {
        obstacle_mask,
        orb_lane,
    }
}

fn splitmix64(input: u64) -> u64 {
    let mut z = input.wrapping_add(0x9E3779B97F4A7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
    (z ^ (z >> 31)) & MASK
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_action_is_rejected() {
        let mut state = GameState::new(0);
        assert_eq!(state.advance_tick(0, 3), Err(GameError::InvalidAction));
    }

    #[test]
    fn empty_batch_is_rejected() {
        let mut state = GameState::new(0);
        assert_eq!(
            state.advance_batch(0, 0, &[]),
            Err(GameError::InvalidBatchLength)
        );
    }
}
