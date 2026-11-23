#!/usr/bin/env bash
# Local end-to-end run of TribeRegistry + indexer, with no real funds.
#
# Starts anvil with Base's chain id, puts mock stock tokens and a mock price feed at the real NVDAc / TSLAc / feed
# addresses (anvil_setCode), deploys TribeRegistry, plays out enlist / recruit / sell / defect / leave, mines two days
# of blocks, runs the indexer against it and checks the API.
#
# Needs foundry (anvil, forge, cast) on PATH, and pnpm install done.
#   bash apps/indexer/scripts/e2e-anvil.sh
#
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
CONTRACTS="$ROOT/contracts"
INDEXER="$ROOT/apps/indexer"
RPC=http://127.0.0.1:${ANVIL_PORT:-8545}
API=http://127.0.0.1:${API_PORT:-42080}
WORK="${E2E_DIR:-$(mktemp -d)}"

# anvil's public default test mnemonic; its keys hold nothing anywhere else.
MNEMONIC="test test test test test test test test test test test junk"
for i in 0 1 2 3 4 5; do
  declare "K$i=$(cast wallet private-key --mnemonic "$MNEMONIC" --mnemonic-index "$i")"
  k="K$i"; declare "A$i=$(cast wallet address --private-key "${!k}")"
done

# Real Base addresses from packages/shared/src/tokens.ts
NVDA=0xb20000000000000000000078ee7ce2fe4908108c; NVDA_FEED=0x04689a41629776563e6822f76f2e57d148d28513
TSLA=0xb2000000000000000000001e800a7f5189430cd0; TSLA_FEED=0xfaf869185383a24f8cb00e27bda6b63b9905dcb4
SHARE=100000000 # 1 share, 8 decimals
DAY_BLOCKS=100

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

echo "work dir: $WORK"
anvil --chain-id 8453 --port "${ANVIL_PORT:-8545}" --silent &
PIDS+=($!)
for _ in $(seq 1 50); do cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.2; done

echo "== mocks at the real token and feed addresses"
place "$(create test/mocks/MockB20Stock.sol:MockB20Stock 8)" "$NVDA"
place "$(create test/mocks/MockB20Stock.sol:MockB20Stock 8)" "$TSLA"
place "$(create test/mocks/MockPriceFeed.sol:MockPriceFeed 8 1)" "$NVDA_FEED"
place "$(create test/mocks/MockPriceFeed.sol:MockPriceFeed 8 1)" "$TSLA_FEED"
NOW=$(cast block --rpc-url "$RPC" latest -f timestamp)
for t in $NVDA $TSLA; do send "$K0" "$t" "setMultiplier(uint256)" 1000000000000000000; done
send "$K0" "$NVDA_FEED" "set(int256,uint256)" 13600000000 "$NOW" # $136
send "$K0" "$TSLA_FEED" "set(int256,uint256)" 25000000000 "$NOW" # $250

echo "== registry"
REGISTRY=$(create src/TribeRegistry.sol:TribeRegistry "$A0")
REGISTRY_BLOCK=$(cast block-number --rpc-url "$RPC")
send "$K0" "$REGISTRY" "addTribe(bytes8,address,address)" 0x4e56444100000000 "$NVDA" "$NVDA_FEED" # 1 NVDA
send "$K0" "$REGISTRY" "addTribe(bytes8,address,address)" 0x54534c4100000000 "$TSLA" "$TSLA_FEED" # 2 TSLA

echo "== play"
mint() { send "$K0" "$1" "mint(address,uint256)" "$2" "$3"; }
mint "$NVDA" "$A1" "$SHARE";            send "$K1" "$REGISTRY" "enlist(uint16,address)" 1 0x0000000000000000000000000000000000000000
mint "$NVDA" "$A2" $((SHARE / 2));      send "$K2" "$REGISTRY" "enlist(uint16,address)" 1 "$A1" # recruit of A1, holds
mint "$NVDA" "$A3" "$SHARE";            send "$K3" "$REGISTRY" "enlist(uint16,address)" 1 "$A1" # recruit of A1, sells
send "$K3" "$NVDA" "transfer(address,uint256)" "$A0" "$SHARE"
mint "$TSLA" "$A4" "$SHARE";            send "$K4" "$REGISTRY" "enlist(uint16,address)" 2 0x0000000000000000000000000000000000000000
mint "$NVDA" "$A4" $((SHARE * 2));      send "$K4" "$REGISTRY" "enlist(uint16,address)" 1 0x0000000000000000000000000000000000000000 # defects
mint "$TSLA" "$A5" "$SHARE";            send "$K5" "$REGISTRY" "enlist(uint16,address)" 2 0x0000000000000000000000000000000000000000
send "$K5" "$REGISTRY" "leave()"

echo "== indexer"
(
  cd "$INDEXER"
  SNAPSHOT_INTERVAL_BLOCKS=$DAY_BLOCKS RPC_URL="$RPC" START_BLOCK=0 REGISTRY_ADDRESS="$REGISTRY" REGISTRY_START_BLOCK="$REGISTRY_BLOCK"     PGLITE_DIR="$WORK/pglite" exec npx ponder start --schema e2e --port "${API_PORT:-42080}" >"$WORK/ponder.log" 2>&1
) &
PIDS+=($!)
for _ in $(seq 1 100); do curl -sf "$API/ready" >/dev/null && break; sleep 2; done
curl -sf "$API/ready" >/dev/null || { tail -40 "$WORK/ponder.log"; exit 1; }

# A "day" here is 100 blocks 864 seconds apart, so two days index in seconds. anvil keeps state only for the
# latest bulk-mined block, so mine up to each snapshot block and let the indexer price it before mining on.
indexed() { curl -s "$API/status" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).base.block.number))'; }
for day in 1 2; do
  target=$((REGISTRY_BLOCK + DAY_BLOCKS * day))
  current=$(cast block-number --rpc-url "$RPC")
  cast rpc --rpc-url "$RPC" anvil_mine "$(cast to-hex $((target - current)))" "$(cast to-hex $((86400 / DAY_BLOCKS)))" >/dev/null
  for _ in $(seq 1 120); do [ "$(indexed)" -ge "$target" ] && break; sleep 1; done
  echo "day $day snapshot at block $target, indexed to $(indexed)"
done

echo "== checks"
A1="$A1" A2="$A2" A3="$A3" A4="$A4" A5="$A5" API="$API" node "$HERE/e2e-check.mjs"
