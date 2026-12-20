#!/usr/bin/env bash
# Run in ImmortalWrt source root, after git clone, before applying config.
set -Eeuo pipefail

[[ -x ./scripts/feeds ]] || { echo 'ERROR: run in the ImmortalWrt source root.' >&2; exit 1; }

# Temporary backport of OpenWrt PR #26444: fixes self-referential Kconfig
# dependencies generated for packages such as dnsdist, snort3 and weechat.
# Fail closed when the upstream implementation changes; do not ignore errors.
patch_file="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/patches/0001-fix-upstream-kconfig-virtual-deps.patch"
meta='scripts/package-metadata.pl'
[[ -f "$meta" && -f "$patch_file" ]] || {
  echo 'ERROR: package-metadata.pl or Kconfig compatibility patch missing.' >&2; exit 1;
}
printf '::group::OpenWrt package-metadata compatibility fix\n'
if grep -Fq 'Re-emitted deps carry the pre-rank' "$meta"; then
  echo 'Upstream self-dependency fix already present; skipping patch.'
else
  patch --batch --forward -p1 --input "$patch_file"
  grep -Fq 'Re-emitted deps carry the pre-rank' "$meta" || {
    echo 'ERROR: expected package-metadata fix was not applied.' >&2; exit 1;
  }
fi
printf '::endgroup::\n'

printf '::group::Update feeds\n'
./scripts/feeds update -a
printf '::endgroup::\n'

# The stock ttyd picker includes inactive devices, aliases, and every IP address.
# Keep the interface choice to devices that are up so the terminal settings page
# stays usable. The ttyd init script still resolves an existing @lan default.
ttyd_patch="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/patches/0002-ttyd-limit-interface-picker.patch"
ttyd_keep="${ttyd_patch%/*}/0003-ttyd-keep-current-binding.patch"
ttyd_view='feeds/luci/applications/luci-app-ttyd/htdocs/luci-static/resources/view/ttyd/config.js'
[[ -f "$ttyd_view" && -f "$ttyd_patch" && -f "$ttyd_keep" ]] || {
  echo 'ERROR: ttyd interface picker file or scope patch missing.' >&2; exit 1;
}
printf '::group::Narrow ttyd interface choices\n'
if grep -Fq 'o.noinactive  = true;' "$ttyd_view"; then
  echo 'ttyd interface picker scope fix already present; skipping patch.'
else
  (cd feeds/luci && patch --batch --forward -p1 --input "$ttyd_patch")
fi
if ! grep -Fq 'function renderTtydInterface(' "$ttyd_view"; then
  (cd feeds/luci && patch --batch --forward -p1 --input "$ttyd_keep")
fi
grep -Fq 'o.noinactive  = true;' "$ttyd_view" && ! grep -Fq 'o.includeips = true;' "$ttyd_view" &&
  grep -Fq 'function renderTtydInterface(' "$ttyd_view" || {
  echo 'ERROR: expected ttyd interface picker changes were not applied.' >&2; exit 1;
}
printf '::endgroup::\n'

# Upstream HomeProxy declares +sing-box. The tiny package provides the
# virtual sing-box name, but relying on variant selection is brittle.
# Fail closed if upstream changed the dependency unexpectedly.
hp='feeds/luci/applications/luci-app-homeproxy/Makefile'
[[ -f "$hp" ]] || { echo "ERROR: Missing $hp; upstream layout changed." >&2; exit 1; }
if grep -Eq '^[[:space:]]*\+sing-box-tiny([[:space:]\\]|$)' "$hp"; then
  echo 'HomeProxy already requires sing-box-tiny.'
elif grep -Eq '^[[:space:]]*\+sing-box([[:space:]\\]|$)' "$hp"; then
  sed -i -E 's/^([[:space:]]*)\+sing-box([[:space:]\\]|$)/\1+sing-box-tiny\2/' "$hp"
  echo 'Patched HomeProxy: +sing-box => +sing-box-tiny.'
else
  echo 'ERROR: HomeProxy dependency pattern changed; review upstream before building.' >&2
  exit 1
fi
grep -Eq '^[[:space:]]*\+sing-box-tiny([[:space:]\\]|$)' "$hp" || {
  echo 'ERROR: HomeProxy tiny dependency not found after patch.' >&2; exit 1;
}

sh "$(dirname "${BASH_SOURCE[0]}")/homeproxy-dns.sh" prepare "${hp%/*}/root/etc/init.d/homeproxy"
sh "$(dirname "${BASH_SOURCE[0]}")/homeproxy-singbox.sh" prepare \
  "${hp%/*}/root/etc/homeproxy/scripts" feeds/packages/net/sing-box/Makefile

printf '::group::Install feeds\n'
./scripts/feeds install -a
printf '::endgroup::\n'
