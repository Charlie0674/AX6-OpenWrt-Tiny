#!/usr/bin/env bash
# Use the same post-defconfig checks as the Tiny Plus release.
set -Eeuo pipefail
exec bash "$(dirname "$0")/verify-ax6-variant.sh" config tiny-plus "${1:-.config}"
