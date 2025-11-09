#!/usr/bin/env bash
set -euo pipefail

BASE_URL=${EKUBO_API_BASE:-"https://starknet-mainnet-api.ekubo.org"}
TOKEN=${1:-ETH}
QUOTE=${2:-USDC}

URL="$BASE_URL/pair/$TOKEN/$QUOTE"

curl -sSL -D - "$URL" | head -n 40
