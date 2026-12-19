# AX6 Tiny Plus 本地构建记录

以 Tide PR #6 的提交为起点，在本机 Ubuntu 24.04 ARM64 虚拟机中构建 `redmi_ax6-stock`。配置将 Tide 主题设为 `CONFIG_PACKAGE_luci-theme-tide=m`，由构建流程产出独立 APK。

## 停止时的进度

- 已准备 AX6 原厂分区目标、安装 feeds，并通过 Tiny Plus 配置校验。
- `make download -j4` 已完成。GCC 交叉工具链的初始和最终编译步骤均已完成，内核头、musl、binutils 和 GDB 也已编译完成。
- 这次构建经用户要求停止。完整镜像打包、实际包清单检查和 28 MiB Factory UBI 校验待续跑。

## 已验证的源码版本

| 输入 | 提交 |
| --- | --- |
| Tide PR #6 | `1f03f6443c88083d461dd873c799d6ddc2f3a0f7` |
| PPE/NSS 源码 | `7d65a3ed836a0071e2f19a5944682f457e02efe0` |
| `feeds/luci` | `e1f0fb3912d78784c8d2cb8007808bdc4a141722` |
| `feeds/packages` | `b772122b36b088ac7fcd157201d79b0e9c1c83b8` |
| `feeds/nss` | `1f60d7e9409930bbd298eae1831c5b76d21eb1d2` |
| 导入包使用的 ImmortalWrt LuCI | `f3a8385c9ed93ded6a6ed61ee481a08d6864dc99` |

`make defconfig` 后的 `.config` SHA256 为 `857340bfa47fd0afdaf17e8cb4e6d37fefd344c6c3c5aa3d1f9c417ba4db358d`。

## 后续构建

后续完整固件由上游 GitHub Actions 构建。镜像、实际软件包清单和 Tide APK 以工作流产物为准。 [完整固件构建工作流](https://github.com/Steven-ZYC/AX6-OpenWrt-Tiny/actions/workflows/release-variants.yml)
