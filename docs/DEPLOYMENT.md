# Deployment

## Program — Solana devnet

1. Install the toolchain pinned by the build package: Rust 1.89.0, Solana CLI 3.1.9, Anchor 1.0.2.
2. Configure Solana CLI for devnet and fund the deployer from the official faucet.
3. Run `anchor build`.
4. Deploy with `anchor deploy --provider.cluster devnet`.
5. Record the program ID and deployment signature in `docs/PROOF.md`.
6. Initialize Config with the verified Circle devnet USDC mint, MagicBlock base VRF queue, and devnet-as validator identity.

Never commit keypairs or deploy to mainnet from this repository.

## Web — Vercel

1. Use Node 24.10.0 and pnpm.
2. Set every variable listed in `.env.example` as a Vercel environment variable.
3. Build command: `pnpm build`.
4. Deploy without static export so `/proof/[run]` and `/rank/[wallet]` remain shareable dynamic routes.
5. Smoke-test logged out: home cup, practice, proof replay, rank verifier, sponsor sheet.
