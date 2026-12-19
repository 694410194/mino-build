# mino-build

Mino 桌面安装包的公壳构建仓：公仓只为吃 GitHub 对 public repo 免费的
Actions runner 额度；产品源码在私仓 `694410194/mino-agent`（BASE +
format-patch 备份形态），workflow 用只读 deploy key checkout 后现场重建。

- 触发：Actions → mac-build / win-build → Run workflow（`workflow_dispatch`）。
- 产物：run 页 artifacts `mino-{mac-arm64,win-x64}-unsigned-*`
  （未签名；mac 首装右键打开或 `xattr -dr com.apple.quarantine`）。
- secrets：`MAC_BUILD_SSH_KEY`（mino-agent 部署密钥私钥）、`MAC_BUILD_KNOWN_HOSTS`。
- 注意：新仓/重建后若 workflow 不被 Actions 索引（`total_count:0`），
  改本仓 workflow 文件任意一行再推即可强制重索引（GitHub 已知 bug，
  空 commit 不触发）。
- Windows 本机打包链仍保留（mino-deploy `scripts/build-win-x64-release.sh`
  + 树外 worktree），作为 CI 之外的可复现备胎。

## 星月酒馆 Tav 构建

星月的产品源码在 `694410194/mino-tav`。本仓的
`.github/workflows/tav-build.yml` 必须与该仓的 `ci/tav-build.yml` 保持同步，
由源码仓的工作流检查器和本仓的 `build-workflow-syntax` 共同校验。

`tav-build` 通过 `workflow_dispatch` 接收源码 ref、release、packages 和请求
关联 ID。它构建网页、Electron 桌面包、Capacitor Android/iOS 包、扩展分片，
并在 release 模式下校验并保留发行草稿。当前星月使用 Electron 和 Capacitor，
旧的 Tauri 工程不再是发布入口。
