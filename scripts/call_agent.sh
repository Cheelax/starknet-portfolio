#!/usr/bin/env bash
set -euo pipefail

BASE_URL=${BASE_URL:-"http://localhost:8787"}
MANIFEST_URL="$BASE_URL/.well-known/agent.json"
PORTFOLIO_URL="$BASE_URL/entrypoints/get_portfolio/invoke"

if [[ $# -lt 1 ]]; then
  cat <<USAGE
Usage: $0 <starknet-address> [includeZeroBalances]

Examples:
  $0 0x4bd3add6d19009c447f54c91c838b69d225fe103c4c960685000897942d8b73
  $0 0x4bd3add6d19009c447f54c91c838b69d225fe103c4c960685000897942d8b73 true

Environment:
  BASE_URL   Override agent URL (default: http://localhost:8787)
USAGE
  exit 1
fi

ADDRESS=$1
INCLUDE_ZERO=${2:-false}

if [[ "$INCLUDE_ZERO" != "true" && "$INCLUDE_ZERO" != "false" ]]; then
  echo "includeZeroBalances must be true or false" >&2
  exit 1
fi

format_json() {
  if command -v jq >/dev/null 2>&1; then
    jq '.'
    return
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 -m json.tool
    return
  fi
  cat
}

# 1. Manifest sanity check
echo "# GET $MANIFEST_URL" >&2
curl -sS "$MANIFEST_URL" | format_json >&2 || true

echo >&2
# 2. Portfolio call
echo "# POST $PORTFOLIO_URL" >&2
PAYLOAD=$(printf '{"input":{"address":"%s","includeZeroBalances":%s}}' "$ADDRESS" "$INCLUDE_ZERO")

curl -sS -X POST "$PORTFOLIO_URL" \
  -H 'content-type: application/json' \
  --data-binary "$PAYLOAD" | format_json
