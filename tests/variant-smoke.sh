#!/usr/bin/env bash
# Offline regression tests for the dual-variant proxy policy and package gates.
set -Eeuo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT

bash "$repo/scripts/verify-ax6-variant.sh" config tiny \
  "$repo/configs/redmi-ax6-ppe-tiny-stock.config"
bash "$repo/scripts/verify-ax6-variant.sh" config tiny-plus \
  "$repo/configs/redmi-ax6-ppe-tiny-plus-stock.config"

# Tiny Plus builds Tide as an APK. Neither image embeds either Tide package.
for setting in y n; do
  sed "s/^CONFIG_PACKAGE_luci-theme-tide=m$/CONFIG_PACKAGE_luci-theme-tide=$setting/" \
    "$repo/configs/redmi-ax6-ppe-tiny-plus-stock.config" > "$temp/tide.config"
  if bash "$repo/scripts/verify-ax6-variant.sh" config tiny-plus "$temp/tide.config" >/dev/null 2>&1; then
    echo "ERROR: Plus accepted Tide configured as $setting" >&2; exit 1
  fi
done
cp "$repo/configs/redmi-ax6-ppe-tiny-stock.config" "$temp/tide.config"
echo 'CONFIG_PACKAGE_luci-theme-tide=m' >> "$temp/tide.config"
if bash "$repo/scripts/verify-ax6-variant.sh" config tiny "$temp/tide.config" >/dev/null 2>&1; then
  echo 'ERROR: Tiny accepted the optional Tide APK selection' >&2; exit 1
fi

base=(
  firewall4 nftables-json kmod-nft-offload ppe-help kmod-nss-wifi-drv
  nss-firmware-ipq807x tc-tiny kmod-sched-flower
  luci luci-mod-system luci-ssl luci-theme-argon luci-i18n-base-zh-cn
)
for pkg in "${base[@]}"; do
  echo "$pkg - 1.0" >> "$temp/tiny.manifest"
done
cp "$temp/tiny.manifest" "$temp/plus.manifest"
echo 'dnsmasq - 2.93-r12' >> "$temp/tiny.manifest"
for pkg in dnsmasq-full luci-app-homeproxy luci-i18n-homeproxy-zh-cn sing-box-tiny kmod-nft-tproxy luci-app-ttyd ttyd luci-app-filemanager luci-app-autoreboot; do
  echo "$pkg - 1.0" >> "$temp/plus.manifest"
done
bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny "$temp/tiny.manifest"
bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny-plus "$temp/plus.manifest"

# The release and PPE experiment must agree on built-in DNS support.
plus="$repo/configs/redmi-ax6-ppe-tiny-plus-stock.config"
bash "$repo/scripts/check-ppe-tiny-config.sh" "$plus"
for option in dnsmasq-full dnsmasq_full_nftset dnsmasq_full_dhcp nftables-json; do
  sed "s/^CONFIG_PACKAGE_$option=y$/CONFIG_PACKAGE_$option=m/" "$plus" > "$temp/not-builtin"
  if bash "$repo/scripts/check-ppe-tiny-config.sh" "$temp/not-builtin" >/dev/null 2>&1; then
    echo "ERROR: Plus accepted $option as a separate module" >&2; exit 1
  fi
done
for extra in dnsmasq=m dnsmasq-dhcpv6=y dnsmasq_full_conntrack=y dnsmasq_full_ipset=y; do
  { cat "$plus"; echo "CONFIG_PACKAGE_$extra"; } > "$temp/extra.config"
  if bash "$repo/scripts/verify-ax6-variant.sh" config tiny-plus "$temp/extra.config" >/dev/null 2>&1; then
    echo "ERROR: Plus accepted $extra" >&2; exit 1
  fi
done

mkdir "$temp/images"
manifest="$temp/images/redmi_ax6-stock.manifest"
cp "$temp/plus.manifest" "$manifest"
bash "$repo/scripts/audit-ppe-tiny-manifest.sh" "$temp/images" "$temp/report"
for pkg in dnsmasq-full nftables-json; do
  sed "/^$pkg /d" "$temp/plus.manifest" > "$manifest"
  if bash "$repo/scripts/audit-ppe-tiny-manifest.sh" "$temp/images" "$temp/report" >/dev/null 2>&1; then
    echo "ERROR: Plus accepted a manifest without $pkg" >&2; exit 1
  fi
done

for package in dnsmasq dnsmasq-dhcpv6 luci-theme-tide tide-kit; do
  cp "$temp/plus.manifest" "$temp/tide.manifest"
  echo "$package - 1.0" >> "$temp/tide.manifest"
  if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny-plus "$temp/tide.manifest" >/dev/null 2>&1; then
    echo "ERROR: Plus accepted an image containing $package" >&2; exit 1
  fi
done

# Tiny must not contain any of the known proxy packages.
if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny "$temp/plus.manifest" >/dev/null 2>&1; then
  echo 'ERROR: Tiny accidentally accepted a proxy-containing manifest' >&2; exit 1
fi
# Plus must include its full stack, including translation.
if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny-plus "$temp/tiny.manifest" >/dev/null 2>&1; then
  echo 'ERROR: Tiny Plus accidentally accepted a proxy-free manifest' >&2; exit 1
fi
sed '/^luci-app-autoreboot /d' "$temp/plus.manifest" > "$temp/no-reboot.manifest"
if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny-plus "$temp/no-reboot.manifest" >/dev/null 2>&1; then
  echo 'ERROR: Plus accepted without autoreboot' >&2
  exit 1
fi
cp "$temp/tiny.manifest" "$temp/extra.manifest"
echo 'luci-app-autoreboot - 1.0' >> "$temp/extra.manifest"
if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny "$temp/extra.manifest" >/dev/null 2>&1; then
  echo 'ERROR: Tiny accepted autoreboot' >&2
  exit 1
fi
sed '/^luci-i18n-base-zh-cn /d' "$temp/tiny.manifest" > "$temp/missing-zh.manifest"
if bash "$repo/scripts/verify-ax6-variant.sh" manifest tiny "$temp/missing-zh.manifest" >/dev/null 2>&1; then
  echo 'ERROR: accepted firmware without Chinese LuCI package' >&2; exit 1
fi
# Ensure first-boot defaults shipped with both builds, and local policies are explicit.
firstboot="$repo/files/etc/uci-defaults/95-ax6-tiny-firstboot"
test -s "$firstboot"
sh -n "$firstboot"
grep -Fq "192.168.123.1" "$firstboot"
grep -Fq "192.168.1.1/24" "$firstboot"
grep -Fq "uci add_list network.lan.ipaddr='192.168.123.1/24'" "$firstboot"
grep -Fq "rebind_protection=0" "$firstboot"
grep -Fq "Not your internet^_^ 5G" "$firstboot"
grep -Fq "Not your internet^_^'" "$firstboot"
grep -Fq "encryption=sae-mixed" "$firstboot"
grep -Fq "key=password123" "$firstboot"
grep -Fq '2g) two_g=1' "$firstboot"
grep -Fq '5g) five_g=1' "$firstboot"
grep -Fq 'files/etc/uci-defaults/95-ax6-tiny-firstboot' "$repo/scripts/prepare-ppe-tiny.sh"
echo 'Variant guard regression tests PASSED'
