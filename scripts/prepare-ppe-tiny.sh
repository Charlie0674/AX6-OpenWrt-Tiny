#!/usr/bin/env bash
# Build-root preparer for combined OpenWrt PPE 6.18 + stock-layout AX6 Tiny.
# Needs repository checkout in parent folder; run inside cloned ppe-nss source.
# Always fail closed if an upstream feed or package layout changes.
set -Eeuo pipefail

[[ -x scripts/feeds ]] || { echo 'ERROR: run inside OpenWrt source root' >&2; exit 1; }
[[ -f ../scripts/prepare-ppe-experiment.sh ]] || { echo 'ERROR: missing stock port script' >&2; exit 1; }
mkdir -p ../ppe-tiny-report
bash ../scripts/prepare-ppe-experiment.sh

# Include the same user-facing defaults in Tiny and Tiny Plus.
# Files land in /etc/uci-defaults/ and apply on a clean initial boot;
# do not edit a running router or touch U-Boot flags here.
test -s ../files/etc/uci-defaults/95-ax6-tiny-firstboot
mkdir -p files/etc/uci-defaults
cp ../files/etc/uci-defaults/95-ax6-tiny-firstboot files/etc/uci-defaults/
test -s files/etc/uci-defaults/95-ax6-tiny-firstboot

cp feeds.conf.default feeds.conf
cat >> feeds.conf <<'FEEDS'
src-git nss https://github.com/JuliusBairaktaris/nss-packages.git;ppe-nss
FEEDS

./scripts/feeds update -a
./scripts/feeds install -a

[[ -f feeds/luci/modules/luci-mod-system/Makefile ]] || {
  echo 'ERROR: missing luci-mod-system' >&2; exit 1
}

# Stage the in-tree Tide packages alongside the imported LuCI packages.
mkdir -p package/ax6-luci
cp -a ../packages/luci-theme-tide ../packages/tide-kit package/ax6-luci/

# Import only the required ImmortalWrt LuCI packages.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git clone --depth 1 --single-branch --branch openwrt-25.12 https://github.com/immortalwrt/luci.git "$work/luci"
git -C "$work/luci" rev-parse HEAD > ../ppe-tiny-report/IMMORTALWRT-LUCI-SHA.txt
for entry in applications/luci-app-homeproxy themes/luci-theme-argon applications/luci-app-autoreboot; do
  [[ -f "$work/luci/$entry/Makefile" ]] || { echo "ERROR: missing ImmortalWrt LuCI package: $entry" >&2; exit 1; }
  cp -a "$work/luci/$entry" package/ax6-luci/
done

sh ../scripts/homeproxy-dns.sh prepare package/ax6-luci/luci-app-homeproxy/root/etc/init.d/homeproxy
sh ../scripts/homeproxy-singbox.sh prepare \
  package/ax6-luci/luci-app-homeproxy/root/etc/homeproxy/scripts \
  feeds/packages/net/sing-box/Makefile

# Match HomeProxy's IP/MAC hint provider to this checkout's firewall widgets.
sh ../scripts/homeproxy-hosts.sh \
  package/ax6-luci/luci-app-homeproxy/htdocs/luci-static/resources/view/homeproxy/client.js \
  feeds/luci/applications/luci-app-firewall/htdocs/luci-static/resources/tools/firewall.js \
  feeds/luci/modules/luci-base/htdocs/luci-static/resources/network.js

python3 - <<'PY'
from pathlib import Path

custom = Path('package/ax6-luci')
for name in ('luci-app-homeproxy', 'luci-theme-argon', 'luci-app-autoreboot'):
    p = custom / name / 'Makefile'
    src = p.read_text()
    old = 'include ../../luci.mk'
    if src.count(old) != 1:
        raise SystemExit(f'ERROR: unexpected LuCI makefile include in {p}')
    p.write_text(src.replace(old, 'include $(TOPDIR)/feeds/luci/luci.mk'))

hp = custom / 'luci-app-homeproxy' / 'Makefile'
src = hp.read_text()
if src.count('+sing-box \\') != 1:
    raise SystemExit('ERROR: HomeProxy dependency changed; do not accidentally include full sing-box')
hp.write_text(src.replace('+sing-box \\', '+sing-box-tiny \\'))
if '+sing-box-tiny \\' not in hp.read_text():
    raise SystemExit('ERROR: HomeProxy tiny dependency was not enforced')

# OpenWrt snapshot's sing-box-tiny currently hardcodes with_quic and may also
# include with_gvisor unless SMALL_FLASH is set. Keep exactly the two features
# we need: uTLS (for Reality fingerprints) and Clash API for HomeProxy status.
sb = Path('feeds/packages/net/sing-box/Makefile')
if not sb.is_file():
    raise SystemExit('ERROR: OpenWrt sing-box Makefile missing')
src = sb.read_text()
old = """ifeq ($(BUILD_VARIANT),tiny)
ifeq ($(CONFIG_SMALL_FLASH),)
GO_PKG_TAGS:=with_gvisor
endif
GO_PKG_TAGS:=$(subst $(space),$(comma),$(strip $(GO_PKG_TAGS) with_quic with_utls with_clash_api badlinkname tfogo_checklinkname0))
else"""
new = """ifeq ($(BUILD_VARIANT),tiny)
# AX6 experimental small variant: VLESS Reality / Shadowsocks + HomeProxy only.
GO_PKG_TAGS:=$(subst $(space),$(comma),$(strip with_utls with_clash_api badlinkname tfogo_checklinkname0))
else"""
if src.count(old) != 1:
    raise SystemExit('ERROR: OpenWrt sing-box tiny build tags changed, review before proceeding')
sb.write_text(src.replace(old, new))
PY

# Optional build-time styling only. Keep the imported Argon package untouched by default.
if [[ "${AX6_ARGON_STYLE:-original}" != original ]]; then
  python3 ../scripts/argon/apply.py package/ax6-luci/luci-theme-argon "$AX6_ARGON_STYLE"
fi

# Tide is optional. Only style the copy staged by the Tide package integration.
if [[ "${AX6_TIDE_STYLE:-original}" != original ]]; then
  python3 ../scripts/tide/apply.py package/ax6-luci/luci-theme-tide "$AX6_TIDE_STYLE"
fi

printf 'Source and feed provenance:\n'
git rev-parse HEAD
for feed in feeds/luci feeds/packages feeds/nss; do
  git -C "$feed" rev-parse HEAD
done
printf 'Experimental PPE + Tiny source preparation complete. NOT flash verified.\n'
