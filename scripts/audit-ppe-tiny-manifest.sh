#!/usr/bin/env bash
# Verify packages after compilation; never claim success merely from .config.
set -Eeuo pipefail
target="${1:-bin/targets/qualcommax/ipq807x}"
report="${2:-../ppe-tiny-report}"
mkdir -p "$report"
shopt -s nullglob
manifests=("$target"/*redmi_ax6-stock*.manifest)
(( ${#manifests[@]} == 1 )) || { echo 'ERROR: stock AX6 manifest missing/ambiguous' >&2; exit 1; }
file="${manifests[0]}"
bash "$(dirname "$0")/verify-ax6-variant.sh" manifest tiny-plus "$file"
cp "$file" "$report/"
printf '# Combined PPE + Tiny package audit\n\n' > "$report/PACKAGE-AUDIT.md"
printf 'Required user-interface, proxy and Qualcomm Wi-Fi package checks: PASS.\n\n' >> "$report/PACKAGE-AUDIT.md"
printf 'Real router hardware, flash/boot and TProxy interaction tests: NOT DONE.\n' >> "$report/PACKAGE-AUDIT.md"
echo 'OK: combined manifest checks PASSED'
