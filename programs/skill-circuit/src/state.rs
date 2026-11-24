use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"config";
pub const CUP_SEED: &[u8] = b"cup";
pub const COURSE_SEED: &[u8] = b"course";
pub const VAULT_SEED: &[u8] = b"vault";
pub const PROFILE_SEED: &[u8] = b"profile";
pub const ENTRY_SEED: &[u8] = b"entry";
pub const RUN_SEED: &[u8] = b"run";
pub const LEADERBOARD_SEED: &[u8] = b"leaderboard";
pub const MAX_ATTEMPTS: u8 = 3;
pub const LEADERBOARD_SIZE: usize = 8;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Eq, PartialEq)]
pub enum CupState {
    Draft,
    Funded,
    Open,
    Closed,
    Cancelled,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Eq, PartialEq)]
pub enum CourseState {
    Pending,
    Seeded,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Eq, PartialEq)]
pub enum RunState {
    Active,
    Delegated,
    Finalized,
    Settled,
}

#[account]
pub struct Config {
    pub authority: Pubkey,
    pub usdc_mint: Pubkey,
    pub vrf_queue: Pubkey,
    pub er_validator: Pubkey,
    pub bump: u8,
}

impl Space for Config {
    const INIT_SPACE: usize = 32 + 32 + 32 + 32 + 1;
}

#[account]
pub struct PlayerProfile {
    pub wallet: Pubkey,
    pub rating_points: u64,
    pub verified_runs: u64,
    pub best_score: u32,
    pub podiums: u32,
    pub last_settled_run: Pubkey,
    pub bump: u8,
}

impl Space for PlayerProfile {
    const INIT_SPACE: usize = 32 + 8 + 8 + 4 + 4 + 32 + 1;
}

#[account]
pub struct PlayerCupEntry {
    pub wallet: Pubkey,
    pub cup: Pubkey,
    pub attempts: u8,
    pub best_run: Pubkey,
    pub best_score: u32,
    pub settled_runs: u8,
    pub bump: u8,
}

impl Space for PlayerCupEntry {
    const INIT_SPACE: usize = 32 + 32 + 1 + 32 + 4 + 1 + 1;
}

#[account]
pub struct Cup {
    pub sponsor: Pubkey,
    pub nonce: u64,
    pub title_hash: [u8; 32],
    pub prize_total: u64,
    pub prize_first: u64,
    pub prize_second: u64,
    pub prize_third: u64,
    pub starts_at: i64,
    pub ends_at: i64,
    pub claim_deadline: i64,
    pub min_rating_points: u64,
    pub settled_entries: u32,
    pub state: CupState,
    pub bump: u8,
}

impl Space for Cup {
    const INIT_SPACE: usize = 32
        + 8
        + 32
        + 8
        + 8
        + 8
        + 8
        + 8
        + 8
        + 8
        + 8
        + 4
        + 1
        + 1;
}

#[account]
pub struct Course {
    pub cup: Pubkey,
    pub state: CourseState,
    pub seed: u64,
    pub seed_slot: u64,
    pub vrf_request: Pubkey,
    pub bump: u8,
}

impl Space for Course {
    const INIT_SPACE: usize = 32 + 1 + 8 + 8 + 32 + 1;
}

#[account]
pub struct Run {
    pub player: Pubkey,
    pub cup: Pubkey,
    pub course_seed: u64,
    pub attempt: u8,
    pub state: RunState,
    pub session_key: Pubkey,
    pub session_token: Pubkey,
    pub next_tick: u16,
    pub next_batch: u16,
    pub lane: u8,
    pub shields: u8,
    pub invulnerable_until: u16,
    pub score: u32,
    pub orbs: u32,
    pub collisions: u32,
    pub checkpoint: [u8; 32],
    pub started_slot: u64,
    pub finalized_slot: u64,
    pub rules_version: u8,
    pub bump: u8,
}

impl Space for Run {
    const INIT_SPACE: usize = 32
        + 32
        + 8
        + 1
        + 1
        + 32
        + 32
        + 2
        + 2
        + 1
        + 1
        + 2
        + 4
        + 4
        + 4
        + 32
        + 8
        + 8
        + 1
        + 1;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Eq, PartialEq, Default)]
pub struct LeaderboardEntry {
    pub player: Pubkey,
    pub run: Pubkey,
    pub score: u32,
    pub finalized_slot: u64,
    pub claimed: bool,
}

impl Space for LeaderboardEntry {
    const INIT_SPACE: usize = 32 + 32 + 4 + 8 + 1;
}

#[account]
pub struct CupLeaderboard {
    pub cup: Pubkey,
    pub entries: [LeaderboardEntry; LEADERBOARD_SIZE],
    pub bump: u8,
}

impl Space for CupLeaderboard {
    const INIT_SPACE: usize = 32 + LeaderboardEntry::INIT_SPACE * LEADERBOARD_SIZE + 1;
}

pub fn config_pda(program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[CONFIG_SEED], program_id)
}

pub fn cup_pda(program_id: &Pubkey, sponsor: &Pubkey, nonce: u64) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[CUP_SEED, sponsor.as_ref(), &nonce.to_le_bytes()],
        program_id,
    )
}

pub fn course_pda(program_id: &Pubkey, cup: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[COURSE_SEED, cup.as_ref()], program_id)
}

pub fn vault_pda(program_id: &Pubkey, cup: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[VAULT_SEED, cup.as_ref()], program_id)
}

pub fn profile_pda(program_id: &Pubkey, wallet: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[PROFILE_SEED, wallet.as_ref()], program_id)
}

pub fn entry_pda(program_id: &Pubkey, cup: &Pubkey, wallet: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[ENTRY_SEED, cup.as_ref(), wallet.as_ref()], program_id)
}

pub fn run_pda(
    program_id: &Pubkey,
    cup: &Pubkey,
    wallet: &Pubkey,
    attempt: u8,
) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[RUN_SEED, cup.as_ref(), wallet.as_ref(), &[attempt]],
        program_id,
    )
}

pub fn leaderboard_pda(program_id: &Pubkey, cup: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[LEADERBOARD_SEED, cup.as_ref()], program_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn account_sizes_fit_delegation_limit() {
        assert!(8 + Config::INIT_SPACE < 10_240);
        assert!(8 + PlayerProfile::INIT_SPACE < 10_240);
        assert!(8 + PlayerCupEntry::INIT_SPACE < 10_240);
        assert!(8 + Cup::INIT_SPACE < 10_240);
        assert!(8 + Course::INIT_SPACE < 10_240);
        assert!(8 + Run::INIT_SPACE < 10_240);
        assert!(8 + CupLeaderboard::INIT_SPACE < 10_240);
    }
}
