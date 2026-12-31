#!/usr/bin/env bash
# Fast no-network checks for repository scripts and workflow helpers.
set -Eeuo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bash -n "$repo"/scripts/*.sh "$repo/tests/smoke.sh"
python3 -B "$repo/tests/argon.py"
python3 -m py_compile "$repo/scripts/check-stock-image.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/scripts" "$work/feeds/luci/applications/luci-app-homeproxy"
mkdir -p "$work/feeds/packages/net/sing-box"
printf 'PKG_VERSION:=1.12.0\n' > "$work/feeds/packages/net/sing-box/Makefile"
# Mock an upstream revision where OpenWrt PR #26444 has already been merged.
# Real builds must apply the patch (or detect it is already present).
printf '# Re-emitted deps carry the pre-rank\n' > "$work/scripts/package-metadata.pl"
printf '#!/bin/sh\nexit 0\n' > "$work/scripts/feeds"
chmod +x "$work/scripts/feeds"
printf 'LUCI_DEPENDS:= \\\n  +sing-box \\\n  +firewall4\n' > "$work/feeds/luci/applications/luci-app-homeproxy/Makefile"
# This synthetic feed has no upstream init script. Check the prepare hook
# arguments here. tests/homeproxy-dns.sh exercises the pinned real init.
mkdir -p "$work/mock/scripts"
cp "$repo/scripts/"{prepare,homeproxy-singbox}.sh "$work/mock/scripts/"
ln -s "$repo/patches" "$work/mock/patches"
cat > "$work/mock/scripts/homeproxy-dns.sh" <<'SH'
test "$1" = prepare && test "$2" = feeds/luci/applications/luci-app-homeproxy/root/etc/init.d/homeproxy
SH
ttyd="$work/feeds/luci/applications/luci-app-ttyd/htdocs/luci-static/resources/view/ttyd/config.js"
mkdir -p "$(dirname "$ttyd")"
cat > "$ttyd" <<'JS'
		o = s.option(widgets.DeviceSelect, 'interface', _('Interface'), _('Network interface to bind (eg: eth0)'));
		o.depends('unix_sock', '0');
		o.nocreate    = true;
		o.includeips = true;

		o = s.option(form.Value, '_unix_sock_path', _('UNIX socket path'), _('UNIX domain socket path (eg: /var/run/ttyd.sock)'));
		o.depends('unix_sock', '1');
JS
(cd "$work" && bash "$work/mock/scripts/prepare.sh")
grep -Fq 'picker.setValue(value)' "$ttyd"
cp "$ttyd" "$work/first.js"
(cd "$work" && bash "$work/mock/scripts/prepare.sh")
cmp "$work/first.js" "$ttyd"
grep -q '^  +sing-box-tiny' "$work/feeds/luci/applications/luci-app-homeproxy/Makefile"
cp "$repo/configs/redmi-ax6-stock.config" "$work/.config"
(cd "$work" && bash "$repo/scripts/check-config.sh")
# Regression test: expanded layout must fail.
printf 'CONFIG_TARGET_qualcommax_ipq807x_DEVICE_redmi_ax6=y\n' >> "$work/.config"
if (cd "$work" && bash "$repo/scripts/check-config.sh" >/dev/null 2>&1); then
  echo 'ERROR: expanded layout incorrectly accepted' >&2; exit 1
fi
# Regression test: multi-device build must be rejected.
sed -i '/^CONFIG_TARGET_qualcommax_ipq807x_DEVICE_redmi_ax6=y$/d' "$work/.config"
printf 'CONFIG_TARGET_MULTI_PROFILE=y\n' >> "$work/.config"
if (cd "$work" && bash "$repo/scripts/check-config.sh" >/dev/null 2>&1); then
  echo 'ERROR: multi-device layout incorrectly accepted' >&2; exit 1
fi
# Regression test: the single-profile selector is required, not TARGET_DEVICE.
sed -i '/^CONFIG_TARGET_MULTI_PROFILE=y$/d' "$work/.config"
sed -i '/^CONFIG_TARGET_qualcommax_ipq807x_DEVICE_redmi_ax6-stock=y$/d' "$work/.config"
if (cd "$work" && bash "$repo/scripts/check-config.sh" >/dev/null 2>&1); then
  echo 'ERROR: missing stock target selector incorrectly accepted' >&2; exit 1
fi
# Construct a minimal synthetic AX6 factory/sysupgrade fixture to test the hard gate.
python3 - "$repo" "$work" <<'PY'
import io
import pathlib
import struct
import subprocess
import sys
import tarfile

repo, work = map(pathlib.Path, sys.argv[1:])
ubi = work / 'redmi_ax6-stock-squashfs-factory.ubi'
sysup = work / 'redmi_ax6-stock-squashfs-sysupgrade.bin'
peb = 128 * 1024
with ubi.open('wb') as stream:
    for vid in (0, 1):
        block = bytearray(peb)
        block[:4] = b'UBI#'
        struct.pack_into('>I', block, 16, 2048)
        block[2048:2052] = b'UBI!'
        struct.pack_into('>I', block, 2056, vid)
        stream.write(block)
with tarfile.open(sysup, 'w') as archive:
    for name in ('CONTROL', 'kernel', 'root'):
        data = b'1'
        entry = tarfile.TarInfo('sysupgrade-redmi_ax6-stock/' + name)
        entry.size = len(data)
        archive.addfile(entry, io.BytesIO(data))
checker = [sys.executable, str(repo / 'scripts/check-stock-image.py'), str(sysup), str(ubi)]
assert subprocess.run(checker, capture_output=True).returncode == 0
with ubi.open('r+b') as stream:
    stream.truncate(29 * 1024 * 1024)
assert subprocess.run(checker, capture_output=True).returncode != 0
PY
# Source-level datapath audit: legacy baseline is reported, never mislabelled as PPE.
mkdir -p "$work/target/linux/qualcommax/ipq807x" "$work/target/linux/qualcommax/image"
printf 'KERNEL_PATCHVER:=6.12\nDEFAULT_PACKAGES += kmod-qca-nss-dp\n' > "$work/target/linux/qualcommax/Makefile"
printf 'CONFIG_NET_DSA=y\n' > "$work/target/linux/qualcommax/ipq807x/config-default"
printf 'define Device/redmi_ax6-stock\nendef\n' > "$work/target/linux/qualcommax/image/ipq807x.mk"
cp "$repo/configs/redmi-ax6-stock.config" "$work/.config"
(cd "$work" && bash "$repo/scripts/audit-datapath.sh" .config datapath-audit.md)
grep -Fq 'Legacy qca-nss-dp' "$work/datapath-audit.md"
grep -Fq 'NOT AVAILABLE via the new upstream' "$work/datapath-audit.md"
# PPE+NSS source without an explicit stock definition must be rejected.
printf 'define Device/redmi_ax6\nendef\n' > "$work/target/linux/qualcommax/image/ipq807x.mk"
if (cd "$work" && bash "$repo/scripts/audit-datapath.sh" .config datapath-audit.md >/dev/null 2>&1); then
  echo 'ERROR: missing stock definition incorrectly accepted by datapath audit' >&2; exit 1
fi
# Experimental PPE-only profile port must match reviewed upstream structure.
mkdir -p "$work/ppe/target/linux/qualcommax/ipq807x" "$work/ppe/target/linux/qualcommax/image"
printf 'KERNEL_PATCHVER:=6.18\n' > "$work/ppe/target/linux/qualcommax/Makefile"
printf 'CONFIG_QCOM_EDMA=y\nCONFIG_QCOM_80211AX_PPE=y\n' > "$work/ppe/target/linux/qualcommax/ipq807x/config-default"
cat > "$work/ppe/target/linux/qualcommax/image/ipq807x.mk" <<'PPE_DEVICE'
define Device/xiaomi_ax3600
  $(call Device/FitImage)
  $(call Device/UbiFit)
  KERNEL_SIZE := 36608k
endef
define Device/redmi_ax6
	$(call Device/xiaomi_ax3600)
	DEVICE_VENDOR := Redmi
	DEVICE_MODEL := AX6
	DEVICE_PACKAGES := ipq-wifi-redmi_ax6
endef
TARGET_DEVICES += redmi_ax6
PPE_DEVICE
# Stock-layout migration also requires DTS, U-Boot env, Wi-Fi, LAN and upgrade hooks.
mkdir -p "$work/ppe/target/linux/qualcommax/dts"
mkdir -p "$work/ppe/target/linux/qualcommax/ipq807x/base-files/lib/upgrade"
mkdir -p "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/board.d"
mkdir -p "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/hotplug.d/firmware"
mkdir -p "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/init.d"
mkdir -p "$work/ppe/package/boot/uboot-tools/uboot-envtools/files"
cat > "$work/ppe/target/linux/qualcommax/dts/ipq8071-ax6.dts" <<'BASE_DTS'
compatible = "redmi,ax6", "qcom,ipq8074";
reg = <0x2dc0000 0x5220000>;
BASE_DTS
cat > "$work/ppe/target/linux/qualcommax/dts/ipq8071-ax3600.dtsi" <<'BASE_DTSI'
compatible = "fixed-partitions";
label = "ubi_kernel";
swport2: port@2 {};
swport3: port@3 {};
swport4: port@4 {};
swport5: port@5 {};
BASE_DTSI
printf 'CONFIG_MTD_QCOMSMEM_PARTS=y\n' > "$work/ppe/target/linux/qualcommax/config-6.18"
cat > "$work/ppe/package/boot/uboot-tools/uboot-envtools/files/qualcommax_ipq807x" <<'PPE_ENV'
redmi,ax6|\
xiaomi,ax3600)
PPE_ENV
cat > "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/board.d/02_network" <<'PPE_NET'
	redmi,ax6|\
	xiaomi,ax3600)
PPE_NET
printf 'redmi,ax6)\n' > "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/board.d/01_leds"
cat > "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/hotplug.d/firmware/11-ath11k-caldata" <<'PPE_WIFI'
	redmi,ax6|\
	xiaomi,ax3600)
PPE_WIFI
cat > "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/init.d/bootcount" <<'PPE_BOOTCOUNT'
boot() {
	case $(board_name) in
	netgear,wax630)
		fw_setenv boot_count 0
	;;
	esac
}
PPE_BOOTCOUNT
cat > "$work/ppe/target/linux/qualcommax/ipq807x/base-files/lib/upgrade/platform.sh" <<'PPE_UPGRADE'
platform_do_upgrade() {
	case "$(board_name)" in
	redmi,ax6)
		nand_do_upgrade "$1"
		;;
	*)
		default_do_upgrade "$1"
		;;
	esac
}
PPE_UPGRADE
(cd "$work/ppe" && bash "$repo/scripts/prepare-ppe-experiment.sh")
grep -Fqx 'TARGET_DEVICES += redmi_ax6-stock' "$work/ppe/target/linux/qualcommax/image/ipq807x.mk"
grep -Fq 'compatible = "redmi,ax6-stock"' "$work/ppe/target/linux/qualcommax/dts/ipq8071-ax6-stock.dts"
grep -Fq 'compatible = "qcom,smem-part"' "$work/ppe/target/linux/qualcommax/dts/ipq8071-ax6-stock.dts"
grep -Fq 'DEVICE_DTS := ipq8071-ax6-stock' "$work/ppe/target/linux/qualcommax/image/ipq807x.mk"
grep -Fq 'redmi,ax6-stock)' "$work/ppe/target/linux/qualcommax/ipq807x/base-files/lib/upgrade/platform.sh"
sh -n "$work/ppe/target/linux/qualcommax/ipq807x/base-files/etc/init.d/bootcount"
sh -n "$work/ppe/target/linux/qualcommax/ipq807x/base-files/lib/upgrade/platform.sh"
cp "$repo/configs/redmi-ax6-ppe-only-stock.config" "$work/ppe/.config"
(cd "$work/ppe" && bash "$repo/scripts/check-ppe-config.sh" .config)
# Upstream image profile change must be a hard error.
if (cd "$work/ppe" && bash "$repo/scripts/prepare-ppe-experiment.sh" >/dev/null 2>&1); then
  echo 'ERROR: repeated PPE stock port unexpectedly accepted' >&2; exit 1
fi
printf 'SMOKE TESTS PASSED\n'
