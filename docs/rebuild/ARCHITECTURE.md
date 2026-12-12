# 工程架构

## 目标边界

```text
CLI / Agent（保留公开命令语义）
    → localhost API（认证、会话权限、输入校验）
    → application controllers（会话、输入、截图、审批、语音）
    → platform adapters（Electron/Windows/文件系统/ASR）
    → typed preload bridge（固定方法、结果与事件）
    → React renderer（投影状态、发出意图）
```

领域状态不依赖 Electron、React 或 DOM。控制器拥有异步操作和取消令牌；Renderer 不发起系统截图，也不保存原窗口句柄。

教学取证与接收传输分离：skill要求画面不足时主动capture；接收优先已验证的宿主桥，wait兜底。当前Session队列/CLI仅实现长轮询，原生适配器是T28，不能把Renderer广播或宿主hook存在当成已唤醒。未来桥拥有会话绑定、可靠接收/ack及健康状态，Renderer边界不变，见[宿主接收契约](HOST-INTEGRATION.md)。

## 工程目录

当前工程：`src/core/`（领域控制器）、`src/shared/`（DTO + schema）、`src/host/`（Electron 与 Windows 适配）、`src/renderer/`（React）和 `bin/`（CLI）。不读取旧 UI 来渲染新界面。

产品安装入口由App、全局`tma`与`skills/teach-me/SKILL.md`组成。`bin/skill.mjs`只负责显式复制/检查技能，使用来源/hash防止覆盖外来或本地修改；不依赖Electron，也不访问教学凭据。CLI用模块路径定位App/协议/技能，用调用者cwd定位scene文件。源码setup构建后全局link并安装Codex技能；独立安装包仍为T08。技能纳入项目记忆源摘要，协议通过`tma protocol`按需提供，避免技能复制一份长协议后漂移。

从空提交重建的历史见 ADR-001。V2 的 `npm run dev` 直接打开工作台服务，`npm start` 启动构建产物，`npm run app` 先构建后启动。命令行按需启动时复用同一个启动器，隔离运行时下载日志与 CLI 结果。

## 状态所有权

| 状态 | 所有者 | Renderer 可见 |
| --- | --- | --- |
| 会话 token、消息队列、ack | 宿主会话服务 | session id、连接与 Agent 状态 |
| 原窗口句柄、截图、采集屏几何、turn id | 输入控制器 | 输入阶段、附件元信息、错误 |
| Agent waiting/thinking/offline | 会话控制器 | 原样投影，不用超时猜“空闲” |
| 语音 starting/recording/transcribing/review | 语音控制器 | 阶段与转写；不覆盖 Agent 状态 |
| Agent 指引、笔迹、隐藏状态 | 场景服务 | 可见性、是否可清除、是否可附画板 |
| 用户画板元素数、清除 epoch | 宿主 | 可清除/可附画板；renderer 持有完整编辑场景与历史 |
| 草稿、展开态、hover | 面板持有文字，宿主持有档位 | 向宿主报告是否有草稿、悬停与尺寸 |

用户画板使用 renderer 中的 Excalidraw 实例持有编辑场景、选择和撤销栈；宿主仅保存元素数与清除代数 epoch。固定 `board-change` DTO 不传第三方任意场景对象，只允许 overlay sender；清除、换屏与替换旧会话递增 epoch，晚到的更新失效。无会话也可绘画；首次连接同一屏幕时保留用户预先画的内容。Agent 场景仍由宿主管理，不能进入用户的选择/橡皮/撤销栈。发送附件由宿主调用固定的用户画板导出函数，合成独立 Agent 笔迹后验证 PNG，并再次校验 turn/session/epoch；编辑器不持有宿主 token 或句柄。内容不跨应用重启持久化。

## 输入事务（M2 的强制设计）

每次输入有唯一 turn id：`preparing → editing/recording → submitting → delivered`，可转 `cancelled/failed`。保存原窗口→抓图→允许聚焦；截图失败可以重试、明确仅发文字或取消。提交成功后清草稿，失败保留。异步回调必须校验 turn id，取消或结束后的截图/语音结果不得污染下一次输入。一次提交防重入；消息有客户端 id，重试不重复投递。

聚焦前截图要求的鼠标实现方案在 ADR-003；M2 未真机验证不能算交付。

投递成功即提交输入事务，随后焦点恢复拒绝只产生“已发送”的独立提示，不重新开放已去重的turn。晚提示不覆盖新turn；Renderer按提交时草稿版本清稿，旧发送回包不得清掉新编辑或移走新turn焦点。真实投递失败仍保留原turn/截图供重试，见ADR-026/T31。

## IPC 与权限

加入审批绑定请求时的Session对象。审批前拒绝已结束目标，批准后再次确认对象仍为当前活跃会话；等待期间结束/替换不能把另一会话凭据返回给旧请求，见T34。

start/attach以HTTP响应连接关闭作为取消信号；未完成审批与选屏绑定自身请求并撤销。start在异步原生取消之后、创建Session之前再检查连接与退出状态，初次启动免审批凭据也在此提交点才消费。迟到选屏动作每次等待后核对请求身份，不能批准后来的选屏请求。会话提交后的响应丢失不回滚已提交会话，见ADR-030/T36。

退出由宿主单次清理事务管理：先结束Session/审批，再分别取消语音、输入并清除endpoint。退出中不再恢复外部焦点，新的业务HTTP/IPC被拒绝；重复关闭共享结果且不会绕过清理。独立清理失败只记录脱敏元数据，5秒总期限后非零退出；正常退出仍保留启动器日志。该边界不是自动重启或会话恢复方案，见ADR-025/T30。

共享协议定义请求、响应与事件；主进程做运行时校验、sender/window 校验和错误归一。preload 仅暴露明确方法（例如 prepareInput、submitInput、cancelInput、subscribeSnapshot），不能暴露通用 send/invoke。每个请求必须有接收器、响应与超时行为测试。订阅返回 unsubscribe，React effect 负责清理。

Electron contextIsolation + sandbox，关闭 nodeIntegration。远程/自定义 HTML 不加载应用 preload；禁止导航、新窗口和网络，固定宿主水印。来源：[Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc)、[Context Isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation)。

## UI 与验证

动效边界按ADR-018/[MOTION.md](MOTION.md)：背景终点使用固定目标盒和identity，原生收紧不再改变旧效果的缩放基准。主进程拥有逻辑尺寸与拖动状态；ResizeObserver只报告带panelLayoutVersion的自然高度，拖动中与过期报告均不写缓存。拖动以固定宽高setBounds平移，不从分数DPI回读值递增尺寸。

ADR-029补充工作区容量：宿主按与setBounds相同的显示器下发panelHeightLimit（CSS px），Renderer约束自然高度并在极短容量下限制草稿可见行数。容量不依赖当前窗口高度；原生/内部动效用DIP，Snapshot动效几何及测高使用CSS px，在宿主边界换算页面zoom。

外观DTO和内建语义token在shared/appearance.ts；宿主解析系统模式并广播，Renderer统一应用配色，设置表单提供局部预览。PanelMotion只管理原生包围范围/transition id/收尾，use-panel-motion驱动合成层，不逐帧跨进程resize。设置拖动仅接收该sender的限定指针增量与拖动id，保留客户区尺寸。主题和后续桌宠表现层边界见[APPEARANCE.md](APPEARANCE.md)。

Renderer 入口按 mode 分为教学面板、overlay、独立设置窗口和无桌面桥接的工作台。设置窗口是可复用的普通BrowserWindow，关闭时隐藏，不接管教学输入；其sender只有设置相关动作白名单。设置保存先持久化再更新运行配置，失败不关闭表单；捕获保护覆盖所有应用窗口。

共享 token 管颜色、字体、间距、圆角；组件按职责拆分 Panel、Conversation 与 Composer。收起只隐藏消息区域，不卸载输入组件。CSS 不承担业务状态机。

单测验证领域判定和取消/去重；组件测试验证交互；协议测试走桥接双方；浏览器验证布局与可访问性；Windows 真机验证焦点、截图、穿透、多屏。jsdom 不承担布局验收。Vite 构建外单跑 tsc。

## 项目记忆的所有权

根 MEMORY.md 负责恢复入口、长期意图和信息归属，不另存任务状态。tasks.json负责状态/依赖/nextUp，PRODUCT/DECISIONS/ACCEPTANCE/evidence负责规格、理由、完成条件和实际观察；PROGRESS只保留当前接续，旧正文归档。`scripts/project-memory.cjs`从任务生成CONTEXT.md，并对显式白名单内的工程源文件计算摘要；不包含自身输出、Git元数据或运行数据，不依赖HEAD或时间戳，避免提交后自失效。文本行尾统一，Windows/CI检出方式不影响结果。

`context:check`检查规范入口链接、复用plan引用校验并只读比较生成内容；源文件变化后必须显式生成并审阅。`npm run check`和CI调用同一命令。该机制只保证结构与同步，无法证明人工接续完整或验证结论真实；功能、平台证据仍按原验收要求管理。实现工具仅用于工程开发，不进入Electron/renderer运行边界。

## 主面板异常恢复

宿主按窗口角色记录renderer-exit。运行期panel renderer退出后，原BrowserWindow重载本地panel；恢复前取消输入/语音代次、待审批和拖动/动效，保留Session、待ack队列与健康overlay。广播跳过已崩溃webContents，恢复不恢复外部焦点、不自动聚焦。新文档的固定snapshot桥调用确认初始化，不新增任意IPC。10秒期限覆盖清理、原生样式调用、load及握手；60秒内第二次异常或失败则有界退出1。旧语音提交失败及旧IPC/快捷键错误以代次隔离，不能覆盖新输入。边界和未发送内容损失提示见ADR-027/T32。

WindowsAdapter的helper生命周期遵循ADR-028：pending/缓冲/closed归属于单个子进程，退出/dispose/超时结算自己的请求；旧事件不能清理替换进程。前台/按键查询失败仍按null/false兜底，窗口策略/样式查询抛固定错误码；宿主以runtimeEvent接收安全诊断。超时不重放原生操作，下一请求按需重建。

## V2 宿主与投递

主进程入口负责平台接线和窗口生命周期。server.ts 只收本机 POST，负责请求上限、断连与响应。lesson.ts 持有唯一 Session，协调连接/选屏/审批、消息和指引。core/decision 和 capture-permission 将计时器绑定单次请求，断开即撤销。会话历史与待确认队列分离，每次 wait 最多 64 条，ack 只能确认已交付的用户消息。客户端只把连接结果中的 ID 打印给调用者。构建版本来自 package.json。

core/frames 管理草稿与已分享画面索引。host/frames 串行采集、保护窗口、写入及缩放，只有投递成功的输入截图或已批准的主动取图才进入可用索引。切屏和教学结束使代次失效。guidance 负责场景和 HTML 生命周期。bridge 核对窗口和主帧，projection 隔离面板记录与其他窗口，画板只在相关状态改变时刷新。Linux 不调用 WindowsAdapter，不能保证排除自己的窗口时拒绝桌面取图。

## V2 指引工作台

浏览器入口及桌面中无 preload 的工作台窗口按需加载 renderer/studio。编辑模型在原图像素坐标工作，工具只产生 shared 定义的图元。教学端与编辑端都使用 Guides，手绘笔迹在桌面另用独立 Canvas 合成画板。练习图是随工程提供的矢量插画。仅由用户导入和导出，场景 JSON 不嵌入原图，未绑定的定位场景仍要求实际可用的画面。工作台不可读取教学会话。overlay 首次编辑时才加载 Excalidraw，之后保留编辑器实例与历史。

## V2 面板与设置

Panel 负责窗口几何、状态、恢复和朗读，Conversation 负责审批、历史和阅读位置，Composer 跨三档保留同一个 textarea。发送回执只清对应草稿版本，待接收与已接收来自会话 ack 水位。Agent 原位追加更新末条消息，回看时按消息 ID 合并未读提示。复制由宿主校验课次及消息编号，笔记只序列化标题和双方正文。

宿主、CLI 和启动器共用 profileDirectory。设置先校验，再尝试注册变更的热键，写入临时文件并更名成功后替换内存值，失败时回滚注册并保留设置窗口。旧配置和新写入均不跨重启保留“本次教学”权限。麦克风采集绑定当次语音 ID，松开、断开、失败和过晚完成均停止媒体轨道。

## Windows 试用包

`npm run package:win` 先构建 UI 和宿主。`scripts/windows/package.mjs` 按实际安装的 Electron 版本和随包摘要校验 Windows x64 压缩包，将白名单内的运行文件写入 `dist/windows/payload/resources/app`，不复制开发依赖、源码映射或用户配置。图标和安装器侧栏使用应用的 SVG 标识。CLI 由 esbuild 独立打包，`tma.cmd` 与 `teach-me-agent.cmd` 在当前命令进程内使用 Electron 自带的 Node.js，启动桌面前清除该运行模式，直接调用同目录的应用。

`installer.nsi` 在当前用户目录安装，创建快捷方式和 HKCU 卸载项。向导启动传 `--welcome`，桌面快捷方式沿用小胶囊。升级和卸载时检测应用占用，卸载只删除安装清单和空目录。安装目录与 `%APPDATA%\teach-me-agent-v2` 分开。`release/` 内的安装包与摘要均不进 Git。`npm run test:win` 需要 Linux、Wine x64 和 Xvfb，创建临时 Wine 配置检测安装、覆盖安装和卸载。

`node scripts/windows/test-payload.mjs` 在图形环境检查打包态首次打开、工作台与内置 CLI 冷启动。Windows 直接运行打包目录内的 EXE。Linux 需要先运行 `npm run desktop:install`，测试将同一份 `resources/app` 放进临时的 Linux Electron 目录，独立于 Windows 安装器测试。
