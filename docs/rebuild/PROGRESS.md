# 当前接续

2026-12-12 · V2 源码与 Windows 试用打包流程位于 refactor/v2，以下记录基于 Ubuntu 和 Node 24。任务状态和下一步见 [任务图](tasks.json) 与 [生成上下文](CONTEXT.md)。前期记录已归档到 [2026-11-04](history/2026-11-04-progress.md) 和 [2026-10-18](history/2026-10-18-progress.md)。

- [宿主与 CLI](evidence/T53.md) 已完成第一轮实测。Linux 只开放可验证的能力，Windows 截图、焦点、语音、真实按键和多屏仍按原任务单独验收。没有据此关闭 T14、T47、T51 或 T52。
- [工作台与面板](evidence/T54.md) 已做浏览器回读、Electron 布局与真实 CLI 贯通测试。桌面端入口为小胶囊的输入图标，在未连接页可开工作台。运行时产物都在忽略目录或临时目录。
- [交付门禁与安装](evidence/T55.md) 在 Ubuntu 通过。浏览器运行 `npm run dev`，桌面运行 `npm run app`。仓库提供[可运行场景](../examples/save.json)，命令和数据边界见[协议](../AGENT-PROTOCOL.md)。
- [Windows x64 试用包](evidence/T56.md) 使用 `npm run package:win` 构建，安装包和校验文件输出到 `release/`。尚未签名。Wine 下原版 Electron 和打包版均在创建首窗时停滞，需在真实 Windows 运行向导及桌面检查。
- [设计依据](DECISIONS.md) 见 ADR-033 至 035。继续时按任务图复核 Windows 恢复、录音与物理显示。当前只做了本地分支提交，未推送远程或发布公开下载。
