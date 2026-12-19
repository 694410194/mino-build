# Mino 构建

本仓维护 Mino 桌面端与星月酒馆的构建、回归检查和安装包核验。修改通过受保护的 master 合并，工作流及交付检查在 PR 上运行。不得上传私有源码、原始测试记录或凭据。

## 主线检查

公开仓 master 的 mainline.yml 每 15 分钟计划检查一次，也可手动运行。它只读星月、桌面端与插件、部署仓、注册服务与 API 的主线引用，按完整提交号发起对应回归。短时间连续推送只取检查时的最新主线。需要立即验证指定提交时直接运行对应工作流。

同一组源码提交在该工作流最近 30 次 master 调用中已有记录就复用链接，包括运行中和失败的任务。失败后查明原因再手动重跑。调度回执只表示已受理，验收要回读目标任务的结论和源码版本。定时任务不会打安装包或发布。

部署巡检 uptime.yml 每半小时读取部署主线的检查脚本。检查失败会在 Actions 中报错，详细输出只留在临时运行器。配置仅限私有部署仓的 DEPLOY_UPTIME_ISSUES_TOKEN 后才同步私有故障单。该令牌需要读取仓库元数据和读写 Issues 的权限。

## Mino 桌面端

在 master 上运行 agent-build，传入 mino-agent 的 master 提交和 mino-plugins 的 main 提交，均为 40 位 SHA。两边实际检出的提交必须匹配。默认运行构建和测试，选中 packages 加做 Windows x64 与 macOS arm64 未签名安装包。两个平台共用 scripts/agent-build.sh。交件前在对应系统启动 Electron，用本机测试服务验证更新渠道切换、下载与旧缓存处理。通过后只在日志记录实际依赖版本组合的 SHA-256。对照两个作业和同次锁文件后，才可在源仓更新对应平台的验证记录。源码读取沿用只读部署密钥 MAC_BUILD_SSH_KEY 与主机指纹 MAC_BUILD_KNOWN_HOSTS。

每份交件只包含核过的文件与 receipt.json。核对源码、插件、构建仓三个提交和更新清单中的文件摘要，检查所有必需任务的结论。此入口不发布版本。

## 星月酒馆 Tav 构建

星月的产品源码在 `694410194/mino-tav`。本仓的
`.github/workflows/tav-build.yml` 必须与该仓的 `ci/tav-build.yml` 保持同步，
由源码仓的工作流检查器和本仓的 `build-workflow-syntax` 共同校验。

`tav-build` 通过 `workflow_dispatch` 接收源码 ref、release、packages 和请求
关联 ID。它构建网页、Electron 桌面包、Capacitor Android/iOS 包、扩展分片，
并在 release 模式下校验并保留发行草稿。当前星月使用 Electron 和 Capacitor，
旧的 Tauri 工程不再是发布入口。
