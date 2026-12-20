include $(TOPDIR)/rules.mk

LUCI_TITLE:=Tide theme for LuCI
LUCI_DEPENDS:=+libopenssl +ca-bundle +luci-theme-bootstrap +ucode-mod-nl80211 +ucode-mod-ubus +ucode-mod-uci +ucode-mod-fs
LUCI_MINIFY_CSS:=0
LUCI_MINIFY_JS:=0
LUCI_MINIFY_UT:=0
PKG_VERSION:=2.8.16
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

define Package/luci-theme-tide/prerm
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ] && [ "$$1" != upgrade ] && [ -x /usr/libexec/tide-radio ]; then
	/usr/libexec/tide-radio off >/dev/null
	/usr/libexec/tide-radio reset >/dev/null
fi
exit 0
endef

define Package/luci-theme-tide/postrm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	if [ "$$(uci -q get luci.main.mediaurlbase)" = /luci-static/tide ]; then
		uci set luci.main.mediaurlbase=/luci-static/bootstrap
	fi
	uci -q delete luci.themes.Tide
	uci commit luci
}
endef

include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage - OpenWrt buildroot signature
