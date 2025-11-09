#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <token> [quote]" >&2
  exit 1
fi

BASE_URL=${BASE_URL:-"http://localhost:8787"}
TOKEN=$1
QUOTE=${2:-USDC}

PAYLOAD=$(printf '{"input":{"token":"%s","quote":"%s"}}' "$TOKEN" "$QUOTE")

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

URL="$BASE_URL/entrypoints/get_token_price/invoke"
echo "# POST $URL" >&2
echo "# payload: $PAYLOAD" >&2
curl -sS -X POST "$URL" \
  -H 'content-type: application/json' \
  --data "$PAYLOAD" | format_json
