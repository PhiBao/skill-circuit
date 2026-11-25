#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export PATH="${NODE_BIN:-$HOME/.local/node24/bin}:${ANCHOR_BIN:-$HOME/.local/anchor/bin}:${SOLANA_BIN:-$HOME/.local/share/solana/install/active_release/bin}:$PATH"

TEST_PATH="${1:-tests}"

# The real ER tests own their documented fully-local MagicBlock stack, including
# the base validator on 8899. Do not start a second validator on that port.
if [[ "$TEST_PATH" == "tests/run-batches.ts" || "$TEST_PATH" == "tests/settle-rank.ts" ]]; then
  anchor build >/dev/null
  pnpm exec vitest run "$TEST_PATH"
  exit
fi

WALLET="/tmp/opencode/skill-circuit-test-wallet.json"
VALIDATOR_LOG="/tmp/opencode/skill-circuit-test-validator.log"

if [[ ! -f "$WALLET" ]]; then
  solana-keygen new --no-bip39-passphrase --silent --outfile "$WALLET" >/dev/null
fi

anchor build >/dev/null

solana-test-validator --reset --quiet >"$VALIDATOR_LOG" 2>&1 &
VALIDATOR_PID=$!
cleanup() {
  kill "$VALIDATOR_PID" >/dev/null 2>&1 || true
  wait "$VALIDATOR_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT

READY=0
for _ in $(seq 1 80); do
  if solana cluster-version --url http://127.0.0.1:8899 >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.25
done
if [[ "$READY" != "1" ]]; then
  echo "local validator failed to start; see $VALIDATOR_LOG" >&2
  exit 1
fi

solana airdrop 100 "$(solana-keygen pubkey "$WALLET")" --url http://127.0.0.1:8899 >/dev/null
anchor deploy --provider.cluster localnet --provider.wallet "$WALLET" --program-name skill_circuit >/dev/null

ANCHOR_PROVIDER_URL="http://127.0.0.1:8899" \
ANCHOR_WALLET="$WALLET" \
pnpm exec vitest run "$TEST_PATH"
