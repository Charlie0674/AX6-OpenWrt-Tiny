include $(TOPDIR)/rules.mk
PKG_NAME:=tide-kit
PKG_VERSION:=2.3.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
include $(INCLUDE_DIR)/package.mk

define Package/tide-kit
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=Tide AX6 defaults and bounded DNS subscription
  DEPENDS:=+ca-bundle +uclient-fetch +rpcd
  PKGARCH:=all
endef

define Package/tide-kit/conffiles
/etc/config/tidekit
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
endef

define Build/Compile
endef

define Package/tide-kit/install
	$(CP) ./files/* $(1)/
endef

define Package/tide-kit/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
  /etc/init.d/tidekit stop
  /usr/libexec/tide-filter remove
  if [ -f /etc/crontabs/root ]; then
    sed -i '/^17 4 \* \* \* \/usr\/libexec\/tide-filter sync # tide-kit$$/d' /etc/crontabs/root
    /etc/init.d/cron restart
  fi
}
endef

$(eval $(call BuildPackage,tide-kit))
