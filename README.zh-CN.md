# Teach me, Agent · V2

[English](README.md) | 简体中文 · [安装指南](INSTALL.md) · [Agent 协议](docs/AGENT-PROTOCOL.md) · [工程架构](docs/rebuild/ARCHITECTURE.md)

在正在使用的软件里学操作。你的 Agent 讲一步，在屏幕上指出位置或提示快捷键，等你操作完再继续。鼠标和键盘始终由你控制。

**桌面伴学**把悬浮对话、穿透式指引和个人画板放在一起。**指引工作台**可以独立打开，直接在本地制作和导出教学标注。界面为中文，CLI 帮助为英文。

## Windows x64 离线试用

双击 `TeachMeAgent-2.0.0-windows-x64-setup.exe`，保持勾选运行应用，点「完成」。在展开的面板里点「指引工作台」即可本地练习，也可以点「复制连接说明」发给自己的 Agent。以后从桌面或开始菜单打开时，点小胶囊的输入图标展开。

安装包未签名，Windows 可能提示未知发布者。安装到当前账户，无需管理员权限或另装 Node.js。安装器不会修改 PATH 或自动写入 Agent 的技能目录。PowerShell 可以直接使用随包命令。

```powershell
& "$env:LOCALAPPDATA\Programs\TeachMeAgent\tma.cmd" doctor
```

退出应用后，可在 Windows「已安装的应用」中卸载。个人配置和单独安装的技能会保留。安装包只作为构建产物交付，Git 不收录二进制。构建者运行 `npm ci`，准备支持 `amd64-unicode` 的 NSIS 3 和 `makensis`，再运行 `npm run package:win`。安装程序和 SHA-256 校验文件生成在 `release/`。验证范围见 [T56](docs/rebuild/evidence/T56.md)。

## 让 Agent 帮你安装

让 Agent 打开仓库，发给它这一句即可。

> 请阅读本仓库的 INSTALL.md，为你当前所在的 Agent 环境安装 Teach me, Agent 及其技能，并验证安装结果。

[安装指南](INSTALL.md)涵盖桌面应用、全局命令和宿主认可的技能目录。从源码安装需要 Node.js 24 或更高版本及 npm。完整桌面功能面向 Windows。带图形桌面的 Linux 可以使用文字、快捷键指引和画板。桌面截图、Windows 系统识音与原软件焦点恢复需要 Windows。

## 先在浏览器试试工作台

在仓库根目录运行以下命令，打开 Vite 打印的本机地址。

```sh
npm ci
npm run dev
```

按 **A** 在湖畔练习图上拖出箭头，按 **V** 移动它，在侧栏改标签，再点「预览」和「导出图片」。按 **S** 画聚光区域，**N** 标序号，**Ctrl+Z** 撤销。也可以拖入、粘贴或打开自己的 PNG、JPEG、WebP。图片在当前页面内处理，刷新或换图前请先导出。

PNG 包含背景和标注。「下载 JSON」保存教学文案和原图像素坐标，不含底图。要发给桌面教学端，请导入本次教学实际返回的画面，在侧栏填写对应的画面编号，再导出。示例图与桌面没有坐标对应关系。

## 安装本机 Agent 入口

### 1. 安装 App 和 CLI

刚刚安装过锁定依赖时可跳过第一行。

```sh
npm ci
npm run build
npm run desktop:install
npm link --offline
tma --version
tma doctor
```

`desktop:install` 会按需下载 Electron。全局命令 `tma` 和 `teach-me-agent` 链接到当前仓库，请保留目录。未注册时可用 `node bin/teach-me.mjs`。`doctor` 检查构建、运行平台、应用版本与连接，不启动窗口。首次教学前 `running` 为 `false` 属于正常情况。

### 2. 安装 skill

把路径替换为你的 Agent 认可的**技能父目录**，只需执行这一条安装命令。

```sh
tma skill install --skills-dir "<你的技能目录>"
```

安装器创建 `teach-me/SKILL.md` 并返回目标路径。按宿主规则重新加载技能，或开启新会话。可以用 `tma skill status --skills-dir "<你的技能目录>"` 检查文件状态。宿主能否识别和调用还需单独验证。

### 3. 让 Agent 连接

告诉 Agent 要学什么，请它使用 `teach-me`。Agent 需要能执行本机命令并接收面板回复。视觉指引还要求能打开图片。若宿主没有技能加载器，可让它直接阅读[教学说明](skills/teach-me/SKILL.md)和 `tma protocol`。

你也可以先用终端扮演教学端。以下[快捷键示例](docs/examples/save.json)不依赖屏幕截图。

```sh
tma start --client lesson --topic "保存文档"
tma show --client lesson docs/examples/save.json --wait --timeout 60
```

在面板里输入回复，按 **Enter**。终端会打印场景交付结果和你的消息，CLI 确认后面板从「待接收」变为「已接收」。运行 `tma wait --client lesson` 继续收消息，`tma clear --client lesson` 清掉指引，`tma stop` 关闭应用。`tma show -` 还可以从标准输入读 UTF-8 场景。

每个对话使用稳定且不同的客户端名，同一教学只保留一个接收者。应用已启动时，新连接要经过面板批准。多屏时按提示选定教学屏幕。Agent 可以使用已验证能唤醒当前对话的会话级事件通路，缺少可靠通路时用 `wait` 或 `say/show --wait`，超时为 1–480 秒。安装技能不会自动注册 hook。

### 可选的 Codex 预设

`tma skill install --agent codex` 安装到 `CODEX_HOME/skills` 或 `~/.codex/skills`。未指定位置的 skill 安装及 `npm run setup` 使用这一默认位置。其他宿主请显式指定 `--skills-dir`。

## 使用桌面应用

`npm start` 启动已构建的版本。`npm run app` 会先构建。点击小胶囊上的笔，未连接时可复制连接说明或打开指引工作台。教学过程中可以复制单条消息，也可以点「复制笔记」取得整课 Markdown 正文，笔记不含附件信息。

| 默认按键 | 行为 |
| --- | --- |
| Ctrl+Alt+W | 单击输入。在 Windows 上按住可说话 |
| Ctrl+Alt+B | 进入画板编辑，再按恢复鼠标穿透 |
| Ctrl+Alt+H | 隐藏或显示 Agent 指引 |
| Ctrl+Alt+N | 条件允许时发送「下一步呢？」或自定义文案 |
| Enter / Shift+Enter / Esc | 发送、换行或取消当前输入 |

设置中可录入快捷键、预览浅色与深色或跟随系统、调整自动收起、共享可见性及语音。画板保留在内存里，切屏或结束前请自行留存所需内容。

**画面共享。** Windows 默认在输入框获得焦点前截取整个教学屏幕，随用户消息附上。可以在本条消息移除截图，或在设置中关闭。截图失败时可重试或仅发文字。Agent 主动请求 `capture` 由另一项权限控制，默认逐次询问。「本次教学」提供三秒倒计时，教学结束或重启后失效。「始终允许」直接同意。选用自定义语音 API 时，录音会发往你配置的服务。

**本地文件。** Windows 默认目录为 `%APPDATA%/teach-me-agent-v2`，Linux 使用 `$XDG_CONFIG_HOME/teach-me-agent-v2` 或 `~/.config/teach-me-agent-v2`。可为 App 与 CLI 设置同一 `TEACH_ME_AGENT_HOME`。启动时清理七天前的教学目录。请妥善保管截图、连接文件与日志。

## V2 变化与排查

- `start` 和 `attach` 只输出 `{"id":"…"}`。后续沿用 `--client` 或 `TEACH_ME_CLIENT`。重复、未知和冲突的选项会在投递前被拒绝。
- 每次 `wait` 最多接收 64 条，输出成功后确认。意外中断后用 `wait` 续收，重复整个组合命令可能再次发送教学内容。
- 定位指引要使用本次教学、当前屏幕实际查看过的已分享截图。用户未提交的草稿图不可用。切换屏幕后需要重新取图。只有快捷键的场景可以省略截图。
- 找不到命令时检查 `npm prefix -g` 和 PATH。版本不一致时结束旧应用，重新构建并启动。启动异常时看 `npm start` 输出和配置目录的 `runtime.log`。远程桌面看不到应用时，检查共享可见性设置。
- Windows 物理设备、不同 DPI、多屏和真实麦克风须单独验证，详见[源码验证](docs/rebuild/evidence/T55.md)和[安装包验证](docs/rebuild/evidence/T56.md)。

## 架构与开发

| 层次 | 职责 |
| --- | --- |
| [CLI](bin/teach-me.mjs) | 参数校验、客户端身份、本机请求、结果输出与接收确认 |
| [Core](src/core) | 会话、输入与语音轮次、审批、画面可见性和坐标映射 |
| [Host](src/host) | 本机 HTTP、教学命令、文件、Electron 窗口、Windows 适配和受限桥接 |
| [Shared](src/shared) | 类型、运行时协议校验、主题和热键 |
| [Renderer](src/renderer) | React 面板、工作台、共用 SVG 指引和按需加载的 Excalidraw 画板 |

`npm run check` 包括规划、项目记忆、分层、lint、格式、Node 测试、类型和生产构建。在有图形桌面的环境下，安装依赖后可运行完整的本机检查。

```sh
npm run check
npx playwright-core install chromium
npm run test:studio
npm run test:desktop
npm run smoke
```

可用 `CHROME` 为 `test:studio` 指定现有 Chromium 可执行文件。`smoke` 会重新构建并运行桌面用例、布局、投递、设置、重启和对应平台的验证。测试会打开窗口，建议使用隔离桌面。

[项目记忆](MEMORY.md) · [任务图](docs/rebuild/tasks.json) · [决策记录](docs/rebuild/DECISIONS.md) · [第三方说明](THIRD-PARTY-NOTICES.md)
