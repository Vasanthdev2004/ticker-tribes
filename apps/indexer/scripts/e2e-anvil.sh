#!/usr/bin/env bash
# Local end-to-end run of TribeRegistry + indexer, with no real funds or networks.
#
# Starts anvil with Base's chain id on Thursday 2026-11-26 00:00 UTC and puts mock stock tokens, mock price feeds
# and mock TWAP pools at the real NVDAc / TSLAc / feed / pool addresses (anvil_setCode). Deploys TribeRegistry and
# plays out enlist / recruit / sell / defect / leave. Then it runs the indexer and steps the clock through daily
# snapshots and Weekend War #1 (Fri 21:00 UTC to Mon 00:00 UTC), with a join, a sale and a +5% NVDA price move
# during the war, and checks the API (scripts/e2e-check.mjs).
#
# Needs foundry (anvil, forge, cast) on PATH, and pnpm install done. Set E2E_THEN to run a command against the
# indexer before it stops (see the end of this file).
#   pnpm --filter indexer e2e
# For a side-by-side run, first build:batch and export TEST_DATABASE_URL pointing to a fresh
# database named tribes_e2e_<run> on 127.0.0.1. Both servers use this disposable local database.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
CONTRACTS="$ROOT/contracts"
INDEXER="$ROOT/apps/indexer"
RPC=http://127.0.0.1:${ANVIL_PORT:-8545}
API=http://127.0.0.1:${API_PORT:-42080}
CHECK_APIS=("$API")
unset DATABASE_URL BATCH_API
if [ -n "${TEST_DATABASE_URL:-}" ]; then
  # Ponder creates its own tables. Never let this fixture use a hosted or shared database.
  node -e 'const u=new URL(process.env.TEST_DATABASE_URL); if(u.hostname!=="127.0.0.1" || !/^\/tribes_e2e_[a-z0-9_]+$/.test(u.pathname) || u.search) process.exit(1)'
  export DATABASE_URL="$TEST_DATABASE_URL"
  BATCH_API=http://127.0.0.1:${BATCH_PORT:-42081}
  CHECK_APIS+=("$BATCH_API")
fi
WORK="${E2E_DIR:-$(mktemp -d)}"

# anvil's public default test mnemonic; its keys hold nothing anywhere else.
MNEMONIC="test test test test test test test test test test test junk"
for i in 0 1 2 3 4 5 6; do
  declare "K$i=$(cast wallet private-key --mnemonic "$MNEMONIC" --mnemonic-index "$i")"
  k="K$i"; declare "A$i=$(cast wallet address --private-key "${!k}")"
done
ZERO=0x0000000000000000000000000000000000000000

# Real Base addresses from packages/shared/src/tokens.ts and pools.ts
NVDA=0xb20000000000000000000078ee7ce2fe4908108c; NVDA_FEED=0x04689a41629776563e6822f76f2e57d148d28513
TSLA=0xb2000000000000000000001e800a7f5189430cd0; TSLA_FEED=0xfaf869185383a24f8cb00e27bda6b63b9905dcb4
NVDA_POOL=0xf668e21993f0acd7ab00bb1cfbaed0df28a3c8ec; TSLA_POOL=0x7a33000372f3f028f074182ccb9d16cbeefbf920
SHARE=100000000 # 1 share, 8 decimals
TICK_BLOCKS=200 # clock tick every 200 blocks; the play below fits between two ticks

utc() { node -e "console.log(Date.parse('$1')/1000)"; }
THU=$(utc 2026-11-26T00:00:00Z)

PIDS=()
cleanup() {
  for p in "${PIDS[@]:-}"; do
    [ -z "$p" ] && continue
    # Git Bash on Windows: kill the native process tree (node under npx), not just the bash wrapper.
    if [ -r "/proc/$p/winpid" ] && command -v taskkill >/dev/null; then
      taskkill //F //T //PID "$(cat "/proc/$p/winpid")" >/dev/null 2>&1 || true
    fi
    kill "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT

send() {
  cast send --rpc-url "$RPC" --private-key "$1" "${@:2}" >/dev/null \
    || { cast call --trace --rpc-url "$RPC" --from "$(cast wallet address --private-key "$1")" "${@:2}" | tail -20; exit 1; }
}
create() { # create <path:Contract> [constructor args...] -> address
  local target=$1; shift
  forge create --root "$CONTRACTS" --rpc-url "$RPC" --private-key "$K0" --broadcast "$target" --constructor-args "$@" \
    | sed -n 's/^Deployed to: //p'
}
place() { # place <deployed> <target>: copy runtime code to a fixed address
  cast rpc --rpc-url "$RPC" anvil_setCode "$2" "$(cast code --rpc-url "$RPC" "$1")" >/dev/null
}
mint() { send "$K0" "$1" "mint(address,uint256)" "$2" "$3"; }
enlist() { send "$1" "$REGISTRY" "enlist(uint16,address)" "$2" "${3:-$ZERO}"; }

echo "work dir: $WORK"
anvil --chain-id 8453 --port "${ANVIL_PORT:-8545}" --timestamp "$THU" --silent &
PIDS+=($!)
for _ in $(seq 1 50); do cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.2; done

echo "== mocks at the real token, feed and pool addresses"
place "$(create test/mocks/MockB20Stock.sol:MockB20Stock 8)" "$NVDA"
place "$(create test/mocks/MockB20Stock.sol:MockB20Stock 8)" "$TSLA"
place "$(create test/mocks/MockPriceFeed.sol:MockPriceFeed 8 1)" "$NVDA_FEED"
place "$(create test/mocks/MockPriceFeed.sol:MockPriceFeed 8 1)" "$TSLA_FEED"
place "$(create test/mocks/MockClPool.sol:MockClPool 0)" "$NVDA_POOL"
place "$(create test/mocks/MockClPool.sol:MockClPool 0)" "$TSLA_POOL"
NOW=$(cast block --rpc-url "$RPC" latest -f timestamp)
for t in $NVDA $TSLA; do send "$K0" "$t" "setMultiplier(uint256)" 1000000000000000000; done
send "$K0" "$NVDA_FEED" "set(int256,uint256)" 13600000000 "$NOW" # $136
send "$K0" "$TSLA_FEED" "set(int256,uint256)" 25000000000 "$NOW" # $250
send "$K0" "$NVDA_POOL" "setTick(int24)" -- -3100
send "$K0" "$TSLA_POOL" "setTick(int24)" -- -12830

echo "== registry"
REGISTRY=$(create src/TribeRegistry.sol:TribeRegistry "$A0")
REGISTRY_BLOCK=$(cast block-number --rpc-url "$RPC")

start_indexers() {
  (
    cd "$INDEXER"
    CLOCK_INTERVAL_BLOCKS=$TICK_BLOCKS RPC_URL="$RPC" \
      REGISTRY_ADDRESS="$REGISTRY" REGISTRY_START_BLOCK="$REGISTRY_BLOCK" PGLITE_DIR="$WORK/pglite" \
      exec node node_modules/ponder/dist/esm/bin/ponder.js start --schema e2e --port "${API_PORT:-42080}" >"$WORK/ponder.log" 2>&1
  ) &
  PIDS+=($!)
  for _ in $(seq 1 100); do curl -sf "$API/ready" >/dev/null && break; sleep 2; done
  curl -sf "$API/ready" >/dev/null || { tail -40 "$WORK/ponder.log"; exit 1; }
  if [ -n "${BATCH_API:-}" ]; then
    (
      cd "$INDEXER"
      CLOCK_INTERVAL_BLOCKS=$TICK_BLOCKS RPC_URL="$RPC" DATABASE_SCHEMA=e2e \
        REGISTRY_ADDRESS="$REGISTRY" REGISTRY_START_BLOCK="$REGISTRY_BLOCK" PORT="${BATCH_PORT:-42081}" \
        exec node dist/batch.mjs >"$WORK/batch.log" 2>&1
    ) &
    PIDS+=($!)
    for _ in $(seq 1 30); do curl -sf "$BATCH_API/ready" >/dev/null && break; sleep 1; done
    curl -sf "$BATCH_API/ready" >/dev/null || { tail -35 "$WORK/batch.log"; exit 1; }
  fi
}

# In dual mode, start before the first army to exercise every event in both runtimes.
if [ -n "${BATCH_API:-}" ]; then
  cast rpc --rpc-url "$RPC" anvil_mine 0x28 0x1 >/dev/null
  start_indexers
fi
send "$K0" "$REGISTRY" "addTribe(bytes8,address,address)" 0x4e56444100000000 "$NVDA" "$NVDA_FEED" # 1 NVDA
send "$K0" "$REGISTRY" "addTribe(bytes8,address,address)" 0x54534c4100000000 "$TSLA" "$TSLA_FEED" # 2 TSLA

echo "== play (Thursday)"
mint "$NVDA" "$A1" "$SHARE";       enlist "$K1" 1
mint "$NVDA" "$A2" $((SHARE / 2)); enlist "$K2" 1 "$A1"                          # recruit of A1
mint "$NVDA" "$A3" "$SHARE";       enlist "$K3" 1 "$A1"                          # recruit of A1, sells at once
send "$K3" "$NVDA" "transfer(address,uint256)" "$A0" "$SHARE"
mint "$TSLA" "$A4" "$SHARE";       enlist "$K4" 2
mint "$NVDA" "$A4" $((SHARE * 2)); enlist "$K4" 1                                # defects TSLA -> NVDA
mint "$TSLA" "$A5" "$SHARE";       enlist "$K5" 2
send "$K5" "$REGISTRY" "leave()"

echo "== indexer"
if [ -z "${BATCH_API:-}" ]; then start_indexers; fi

# anvil keeps state only for the latest bulk-mined block, so mine up to each clock tick, give the tick block the
# wanted time, and let the indexer process it before going on.
indexed() { curl -s "$1/status" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).base.block.number))'; }
tick_at() { # tick_at <ISO time>
  local ts current target
  ts=$(utc "$1")
  current=$(cast block-number --rpc-url "$RPC")
  target=$((REGISTRY_BLOCK + TICK_BLOCKS * ((current - REGISTRY_BLOCK) / TICK_BLOCKS + 1)))
  [ $((target - current)) -gt 1 ] && cast rpc --rpc-url "$RPC" anvil_mine "$(cast to-hex $((target - current - 1)))" 0x1 >/dev/null
  cast rpc --rpc-url "$RPC" evm_setNextBlockTimestamp "$ts" >/dev/null
  cast rpc --rpc-url "$RPC" evm_mine >/dev/null
  for url in "${CHECK_APIS[@]}"; do
    for _ in $(seq 1 120); do [ "$(indexed "$url")" -ge "$target" ] && break; sleep 1; done
    [ "$(indexed "$url")" -ge "$target" ] || { echo "$url stuck before block $target"; tail -40 "$WORK"/*.log; exit 1; }
  done
  echo "tick $1 at block $target"
}

tick_at 2026-11-27T00:10:00Z                                       # daily snapshot, Friday
NOW=$(utc 2026-11-27T20:00:00Z)                                    # feeds update at Friday's close, then freeze
send "$K0" "$NVDA_FEED" "set(int256,uint256)" 13600000000 "$NOW"
send "$K0" "$TSLA_FEED" "set(int256,uint256)" 25000000000 "$NOW"
tick_at 2026-11-27T21:05:00Z                                       # War #1 baseline

echo "== play (weekend)"
mint "$TSLA" "$A6" "$SHARE";       enlist "$K6" 2                  # TSLA gains a holder
send "$K2" "$NVDA" "transfer(address,uint256)" "$A0" $((SHARE / 2)) # NVDA loses A2
send "$K0" "$NVDA_POOL" "setTick(int24)" -- -3588                  # NVDA +5.0% onchain

tick_at 2026-11-28T00:10:00Z                                       # daily + live score
tick_at 2026-11-29T00:10:00Z                                       # daily + live score
tick_at 2026-11-30T00:10:00Z                                       # daily + final score

echo "== checks"
for url in "${CHECK_APIS[@]}"; do
  echo "== $url"
  WAR_ID=$(utc 2026-11-27T21:00:00Z) A1="$A1" A2="$A2" A3="$A3" A4="$A4" A5="$A5" A6="$A6" API="$url" \
    node "$HERE/e2e-check.mjs"
done

if [ -n "${BATCH_API:-}" ]; then
  node "$HERE/compare-tables.mjs"
  (cd "$INDEXER" && pnpm exec vitest run scripts/batch-database.test.ts)
fi

# Optional: run something against the indexer before it shuts down, e.g. the bot preview:
#   E2E_THEN='pnpm --filter bot preview' pnpm --filter indexer e2e
if [ -n "${E2E_THEN:-}" ]; then INDEXER_URL="$API" bash -c "$E2E_THEN $A1 NVDA"; fi
