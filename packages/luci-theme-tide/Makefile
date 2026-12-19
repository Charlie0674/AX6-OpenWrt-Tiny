include $(TOPDIR)/rules.mk

LUCI_TITLE:=Tide theme for LuCI
LUCI_DEPENDS:=+luci-theme-bootstrap
LUCI_MINIFY_CSS:=0
LUCI_MINIFY_JS:=0
LUCI_MINIFY_UT:=0
PKG_VERSION:=2.8.0
PKG_RELEASE:=2
PKG_LICENSE:=Apache-2.0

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
