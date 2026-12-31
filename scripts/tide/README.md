# Tide 三套可选外观

这些配色适用于 Tide 2.8.16。需要先在同一源码树中合入 [Tide 主题](https://github.com/Steven-ZYC/AX6-OpenWrt-Tiny/pull/6)，包括软件包和构建脚本。仅含 Argon 的源码树可照常构建，显式选择 Tide 外观时若缺少主题，准备步骤会报错。

在 OpenWrt 源码目录执行构建说明中的源码准备步骤时，选择以下命令之一。

| 外观 | 准备源码 |
| --- | --- |
| Tide 原版（默认） | `bash ../scripts/prepare-ppe-tiny.sh` |
| 湖青 | `AX6_TIDE_STYLE=v1 bash ../scripts/prepare-ppe-tiny.sh` |
| 星夜 | `AX6_TIDE_STYLE=v2 bash ../scripts/prepare-ppe-tiny.sh` |
| 晨光 | `AX6_TIDE_STYLE=v3 bash ../scripts/prepare-ppe-tiny.sh` |

继续原来的 Tiny Plus 构建和可选 Tide APK 安装流程。每次只打包一种外观，独立于 `AX6_ARGON_STYLE`。默认构建和 GitHub Actions 保留原样。

在已准备好源码的构建目录中，编译前也可单独运行以下命令。将 `v1` 换成 `v2`、`v3` 或 `original` 可以切换或还原。

```sh
python3 ../scripts/tide/apply.py package/ax6-luci/luci-theme-tide v1
```

只在构建副本的 `htdocs/luci-static/tide/cascade.css` 末尾附加样式。保留原有顶部导航、菜单文字、明暗切换、自定义标志、登录页和操作逻辑。不会向路由器写入设置。外观在构建时选定，LuCI 中仍显示 Tide。

在仓库根目录执行 `python3 -B scripts/tide/test_skins.py` 可检查三套外观的切换与还原。包含 Tide 源码时自动测试完整包的临时副本，否则使用最小样例。
