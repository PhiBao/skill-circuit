use anchor_lang::prelude::*;

#[error_code]
pub enum SkillCircuitError {
    #[msg("Invalid cup state")]
    InvalidCupState,
    #[msg("Invalid course state")]
    InvalidCourseState,
    #[msg("Invalid run state")]
    InvalidRunState,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Invalid prize split")]
    InvalidPrizeSplit,
    #[msg("Cup has not opened")]
    CupNotOpen,
    #[msg("Cup has ended")]
    CupEnded,
    #[msg("Attempt limit reached")]
    AttemptLimitReached,
    #[msg("Rating requirement not met")]
    RatingTooLow,
    #[msg("Invalid session signer")]
    InvalidSessionSigner,
    #[msg("Invalid batch")]
    InvalidBatch,
    #[msg("Run is not finalized")]
    RunNotFinalized,
    #[msg("Run is not settled")]
    RunNotSettled,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Not a winner")]
    NotAWinner,
    #[msg("Claim window is still open")]
    ClaimWindowOpen,
    #[msg("Invalid VRF callback")]
    InvalidVrfCallback,
    #[msg("Account too large")]
    AccountTooLarge,
    #[msg("Invalid cup schedule")]
    InvalidCupSchedule,
    #[msg("Insufficient funds")]
    InsufficientFunds,
    #[msg("Cup has not started")]
    CupNotStarted,
    #[msg("Cup has not ended")]
    CupNotEnded,
    #[msg("Invalid action")]
    InvalidAction,
    #[msg("Invalid batch length")]
    InvalidBatchLength,
    #[msg("Wrong batch index")]
    WrongBatchIndex,
    #[msg("Run is already finished")]
    RunFinished,
    #[msg("Run is not finished")]
    RunNotFinished,
    #[msg("Claim deadline has passed")]
    ClaimWindowClosed,
    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,
}
