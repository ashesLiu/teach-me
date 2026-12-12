# Agent 使用协议（V2）

全局 CLI：`tma`（兼容 `teach-me-agent`）；未注册时用 `node bin/teach-me.mjs`。产品与协议Agent无关，需要宿主能执行本地命令、查看图片并可靠接收App消息。源码安装：`npm ci`、`npm run build`、`npm run desktop:install`、`npm link --offline`，再按[skill安装步骤](../README.md#2-install-the-skill)显式选择宿主技能父目录。App由start按需启动，源技能见[SKILL.md](../skills/teach-me/SKILL.md)。

每个 Agent 使用稳定、不同的 `--client 名称`，或设置 `TEACH_ME_CLIENT`。有 CODEX_THREAD_ID 时默认使用它；无法识别宿主时默认 default。同名 client 会复用连接凭据，不能代表两个独立 Agent。以下命令均以 `tma` 为前缀。

先用 `doctor` 确认构建、版本与平台。`desktopCapture=false` 时使用文字与无需坐标的快捷键指引，禁止假定当前屏幕状态。`connected` 根据宿主当前连接判断，面板「已接收」只代表 CLI 已确认该条消息，不保证模型已经读完。

## 教学循环

1. `start --topic '学习目标' [--display ID]` 启动宿主并连接。由 CLI 拉起的第一次 start 免审批；已运行宿主上的新连接需要用户批准。多屏且没指定 ID 时请用户选屏。
2. 在支持桌面截图的平台，需要界面信息时先观察：打开新消息全部`shots.path`；没有足够新的相关画面则主动`capture`，打开返回的`shot.path`再判断。首次视觉指引、操作后状态未知、指错/新弹窗或错误都要重新取证；用户已附足够新的图时复用，小图标用zoom，概念问题不无谓抓屏。
3. 预计取证或分析耗时明显时，先`say '我看一下屏幕…'`一句极短反馈再继续，快速问答不加。`say '先打开文件菜单。'`只发短句，或`show scene.json`显示指引并说一句；scene绑定实际查看的shot。用户亲自操作，不代点击、滚动或输入。拒绝取图后不循环申请或盲猜当前坐标。
4. Agent按当前环境自主选择收消息方式：合适时复用或用受支持的会话级设施接通hook/事件通道，确认App消息能送回当前对话并在空闲时触发处理后使用。没有可用或可验证通路时用wait；只发现hook能力不算接入。按所选通路取消息/附件并可靠接收后确认，不能同时开第二消费者。使用wait兜底时，每步末尾的say/show可加`--wait`把交付与回到等待合并为一个命令，不得与单独wait并发。
5. 兜底时`wait --timeout 480`，外层工具允许至少490秒或通过后台会话续等；只能有一个wait。超时安静再等，ended/用户停止时结束；收到消息回到观察与教学，不因超时定时抓图。

连接请求在审批或选屏期间断开时，对应请求会撤销；批准后、会话提交前断开也不会继续创建会话，可以重新运行start。attach断开只撤销自身审批，保留原会话。已提交会话后的响应丢失不自动回滚会话；可从status确认状态后重新attach。

wait 先把结果写到 stdout 并等待写入回调，再确认消息；未确认的消息会在后续 wait 重发。进程/工具被打断后继续等待，避免重复教学。

安装skill不会注册hook或自动获得唤醒能力，Agent在教学时自行决定是否接通。通用指引不按具体Agent分支；工程契约与历史调查见[HOST-INTEGRATION.md](rebuild/HOST-INTEGRATION.md)，不是运行教学的必读宿主手册。原生通路失效时停止旧消费者、保留待处理消息后降级wait，教学结束清理会话级监听。

## 命令

| 命令 | 行为 |
| --- | --- |
| start / attach --session ID | 建立教学 / 审批连接 |
| status | 会话、待确认条数、选屏，已连接客户端可见最近分享的画面 |
| doctor | 检查构建、平台和连接，不启动应用 |
| wait [--timeout 秒] | 兼容兜底接收，默认480秒；输出后CLI自动ack |
| say 文本 [--append] [--wait] | 面板显示 Agent 的短句；--append 追加到本会话最后一条Agent消息（无上一条/上一条非Agent或已结束报错；单次≤8000、累计≤16000）；--wait 交付后立即长轮询接收（同wait，可配 --timeout），输出 {delivered, messages, ended, timeout}，打印后自动ack |
| show JSON、文件或 - [--wait] | 必须含非空 say；一次替换整个 Agent 场景；--wait 同say |
| capture | Agent主动请求当前画面，遵守审批；返回shot.path须打开，内部最多三次尝试 |
| zoom --shot s1 --rect x,y,w,h | 从同一帧的原始像素裁切，不重新截图 |
| clear | 仅清 Agent 指引；--all 也清用户笔迹，需要用户授权 |
| board | 报告用户和 Agent 笔迹数量 |
| stop | 结束并关闭应用 |
| help / --help / --version | 查看英文命令帮助与版本，不启动 App |
| protocol | 输出本协议，不依赖当前工作目录 |
| skill install --skills-dir 目录 | 安装/更新通用教学skill；支持--agent codex位置预设与install-skill别名 |
| skill status / path | 查看安装状态/目标；--skills-dir 可指定技能父目录 |

通用安装用--skills-dir指定宿主认可的技能父目录，安装器会在其中创建teach-me/SKILL.md；status使用同一目录验证。文件安装与宿主发现分别确认，不支持skill加载时可让Agent直接读取指引并调用CLI。未指定目录时仍兼容Codex预设，位置为CODEX_HOME/skills/teach-me或~/.codex/skills/teach-me；现有npm run setup也保留构建/link/安装Codex预设的快捷行为。

安装器不会修改其他Agent配置，不覆盖外来技能或已修改的安装内容；再次install可更新本工具管理且未经修改的版本，之后按宿主规则重载。V2 的 start 和 attach 只输出会话 id。不要复制本地 endpoint 或客户端文件。

## 场景

```json
{"say":"点这里打开文件。","shot":"s1","pattern":"point","to":[100,80],"label":"文件"}
```

基础 items：arrow、box、spotlight、label、keys、stroke、click、drag、path、step、scroll、html。pattern 当前支持 point/highlight/keys/click/drag。整个场景共用一张 shot，不支持逐 item 混用截图。

HTML 示例：`{"type":"html","rect":[100,100,300,180],"html":"<div>解释</div>","ttl":15000}`。最多一段、256KB、屏幕面积最多 35%、TTL 最多 60 秒。禁止 file，素材仅 data/blob；宿主水印不由内容控制。资源占用有看门狗，但尚未完成硬上限验收。

返回图片长边最多 1024；几何换算使用采集时的屏幕 bounds/scaleFactor。zoom 保留 crop 偏移，仍按 zoom 返回图片的像素画。屏幕变更后旧坐标被拒绝，先重新 capture。

## 已知限制

组合命令（--wait）的交付与接收不是事务：进程在打印前被杀时未ack的消息仍会重投递，但整条命令重跑会重复交付say/show。除组合命令外，wait与say/show仍是独立进程调用。

CLI当前只交付wait接收路径：超时后重新wait，CLI输出后自动ack，处理消息并按需观察/主动capture后继续接收。Agent自主选择或接通的原生通路未验证前，退出等待不会自动被应用唤醒。无活跃wait且ready 15秒或thinking 5分钟无活动时，面板提示连接待确认；消息保留到同一会话重连。活跃长轮询不会因此超时。自选原生通路须兼顾健康状态及可靠ack，不能只移除wait。

CLI 的 wait 默认等待 480 秒，使用 node:http 的明确请求期限。若命令失败，保留具体错误，先用 status 判断应用/会话是否仍在：同一会话仍活跃时可重试；应用已退出或会话变更须报告，不能声称仍在监听。本地 runtime.log 只记录进程/等待生命周期，不含消息内容。

V2 仅支持本协议列出的命令。热键默认为 Ctrl+Alt+W（唤醒输入/按住说话）、Ctrl+Alt+H（指引显隐）、Ctrl+Alt+B（开关用户画板）和 Ctrl+Alt+N（发送继续教学，同"下一步呢？"按钮），可在设置窗口修改；保存时应用，被占用或冲突保留原设置。不要把未支持的旧命令写进 Agent 工作流。源码版全局命令依赖 checkout。Windows x64 试用安装包附带独立命令，在 PowerShell 中把本文的 `tma` 替换为 `& "$env:LOCALAPPDATA\Programs\TeachMeAgent\tma.cmd"`，无需全局注册。

截图保留在用户数据目录的 sessions 下，默认启动时清理七天前的会话；本地 ASR 的临时录音在成功或失败后删除。不要把这些文件加入 Git。

## V2 调用约定

参数按命令严格校验。拼写错误、多余参数、重复选项、未搭配 --wait 的 --timeout 会在投递前失败。超时为 1–480 的整数秒。使用 `tma say -- "--help"` 发送以连字符开头的文字。show 支持 `tma show -` 读取标准输入。只有 keys 的场景可省略 shot 并无需取图；定位指引仍需打开并绑定正确的画面。每次 wait 最多接收 64 条，继续 wait 取余下消息。用户未提交或放弃的输入截图不会列入 status，也不能用于画指引。Linux 文字模式不支持桌面截图或 Windows 系统识别。

Windows 的用户输入默认在聚焦前取图，可按条排除。Agent 主动 capture 默认逐次审批，本次教学允许时倒计时三秒可打断，打断后恢复逐次询问界面。始终允许时直接采集。切屏或结束后，旧画面不可用于指引或 zoom。工作台导出的 JSON 不含原图，必须核对实际教学画面及 shot 对应关系。
