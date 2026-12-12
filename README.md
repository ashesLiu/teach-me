# Teach me, Agent · V2

English | [简体中文](README.zh-CN.md) · [Agent setup](INSTALL.md) · [Protocol](docs/AGENT-PROTOCOL.md) · [Architecture](docs/rebuild/ARCHITECTURE.md)

Learn a tool while you use it. Your existing Agent explains one step, points to a control or shows a shortcut, and waits for your reply. You keep control of the mouse and keyboard.

**Desktop** pairs a floating conversation with a transparent guide layer and your own drawing board. **Studio** lets you build and export guides locally, even without an Agent. The interface is in Chinese. CLI help is in English.

## Windows x64 offline trial

Run `TeachMeAgent-2.0.0-windows-x64-setup.exe` and leave the launch option checked. Choose **指引工作台** in the welcome panel to practice locally, or **复制连接说明** to send connection instructions to your Agent. On later launches, use the input icon on the floating bar to open the panel.

This trial is unsigned. Windows may show an unknown publisher warning. It installs for your account without administrator privileges or a separate Node.js installation. It leaves PATH and Agent skills unchanged. Use the bundled CLI from PowerShell.

```powershell
& "$env:LOCALAPPDATA\Programs\TeachMeAgent\tma.cmd" doctor
```

Quit the App before removing it through Windows Installed apps. Your profile and separately installed skills remain. The binary is a build artifact and is excluded from Git. To build it, run `npm ci` and install NSIS 3 with the `amd64-unicode` target and `makensis` on PATH. Run `npm run package:win` to generate the installer and SHA-256 file in `release/`. See [installer checks](docs/rebuild/evidence/T56.md).

## Let your Agent install it

Open this checkout in your Agent and send one request.

> Read INSTALL.md in this repository, install Teach me, Agent and its skill for your current Agent environment, and verify the installation.

The [installation guide](INSTALL.md) covers the desktop App, global command, and the skills directory recognized by your host. Source installation requires Node.js 24 or later and npm. Windows is the full desktop target. Linux with a graphical display supports text, shortcut guides, and the board. Screen capture, Windows speech recognition, and restoring another app’s focus require Windows.

## Try Studio in a browser

From the repository root, run the following and open the local URL printed by Vite.

```sh
npm ci
npm run dev
```

Press **A** and drag an arrow onto the lake illustration. Press **V** to move it, edit its label in the sidebar, then choose **预览** and **导出图片**. Try a spotlight with **S**, numbered steps with **N**, and undo with **Ctrl+Z**. Drop, paste, or open a PNG, JPEG, or WebP to use your own image. Images stay in this browser tab. Export before reloading or replacing the image.

PNG includes the background and marks. **下载 JSON** exports the instruction and its layers in source pixels, without the image. For live positioning, use the exact frame from the current lesson and enter its shot ID before exporting. The sample illustration has no link to your desktop.

## Install for your Agent

### 1. Install the App and CLI

Run from the checkout. Skip `npm ci` if you just installed the locked dependencies.

```sh
npm ci
npm run build
npm run desktop:install
npm link --offline
tma --version
tma doctor
```

`desktop:install` downloads the Electron runtime if needed. `npm link` registers `tma` and `teach-me-agent` against this checkout. Keep it in place. The source command is `node bin/teach-me.mjs`. `doctor` checks the build, platform, running App version, and connection without opening a window. A stopped App is normal before your first lesson.

### 2. Install the skill

Replace the path with the skills **parent directory** recognized by your Agent.

```sh
tma skill install --skills-dir "<your-agent-skills-directory>"
```

The command creates `teach-me/SKILL.md` and reports the destination. Reload skills or open a new Agent session. Optionally check the same directory with `tma skill status --skills-dir "<your-agent-skills-directory>"`. An installed file and successful discovery by the host are separate checks.

### 3. Connect your Agent

Ask your Agent to use `teach-me` for a specific task. It needs local command execution and a way to receive your replies. Visual instruction also requires an image viewer. Without a skill loader, have it read the [teaching instructions](skills/teach-me/SKILL.md) and `tma protocol`.

To try the same flow manually without a model, use these commands in one terminal. The included [shortcut scene](docs/examples/save.json) works without a screenshot.

```sh
tma start --client lesson --topic "Save a document"
tma show --client lesson docs/examples/save.json --wait --timeout 60
```

Type a reply in the panel and press **Enter**. The terminal prints the delivered scene and your message. The receipt changes from **待接收** to **已接收** after the CLI acknowledges it. Use `tma wait --client lesson` to keep receiving, `tma clear --client lesson` to remove the guide, or `tma stop` to close the App. `tma show -` accepts a UTF-8 scene from stdin.

Keep one stable client name per conversation and one inbox consumer. A running App asks before accepting a new connection. Select a teaching display when prompted. A verified session-specific event route may handle incoming messages. Otherwise the Agent uses `wait` or `say/show --wait`, with a timeout of 1–480 seconds. Installing the skill does not register a hook.

### Optional Codex preset

`tma skill install --agent codex` uses `CODEX_HOME/skills` or `~/.codex/skills`. This is also the default for an unqualified skill install and the shortcut `npm run setup`. Other hosts can supply `--skills-dir` explicitly.

## Using the desktop

`npm start` opens the built App. `npm run app` rebuilds first. Click the pen on the small capsule for connection instructions or **指引工作台**. After connecting, open the conversation to copy an individual message or **复制笔记** for a Markdown transcript without attachment metadata.

| Default | Action |
| --- | --- |
| Ctrl+Alt+W | Start typing. Hold on Windows for push-to-talk. |
| Ctrl+Alt+B | Edit your board, then return to click-through mode. |
| Ctrl+Alt+H | Hide or show Agent guides. |
| Ctrl+Alt+N | Send the configured next-step prompt when available. |
| Enter / Shift+Enter / Esc | Send, insert a newline, or cancel the active text turn. |

Settings include shortcut recording, light/dark/system appearance, auto-collapse, screen sharing, and speech options. The board is in memory. Save any work you need before ending the session or switching displays.

**What gets shared.** On Windows, user messages include the teaching screen by default. The App takes the frame before focusing the composer. Remove it for this turn or turn automatic attachment off in settings. A failed capture offers a text-only retry. The Agent’s own `capture` requests use a separate permission setting, initially asking every time. The current-lesson permission has an interruptible three-second countdown and resets at lesson end or restart. Always allow skips that countdown. A custom speech endpoint receives audio when selected.

**Local files.** The profile defaults to `%APPDATA%/teach-me-agent-v2` on Windows and `$XDG_CONFIG_HOME/teach-me-agent-v2` or `~/.config/teach-me-agent-v2` on Linux. Set `TEACH_ME_AGENT_HOME` consistently to override it. Startup prunes sessions older than seven days. Keep screenshots, connection files and logs private.

## V2 changes and troubleshooting

- `start` and `attach` print only `{"id":"…"}`. Keep the same `--client` or `TEACH_ME_CLIENT`. Unknown, repeated and incompatible flags fail before delivery.
- `wait` returns up to 64 messages and acknowledges after writing stdout. After interruption, resume with `wait`. Replaying a combined command can resend its outgoing message.
- A positioning scene uses an inspected, shared frame from this display and lesson. Unsent drafts stay private. After a display change, capture a new frame. A shortcut-only scene can omit the frame.
- Missing command? Check `npm prefix -g` and PATH. For a version mismatch, end the old App, rebuild and restart. For launch failures, run `npm start` and inspect `runtime.log` in the profile. Remote viewers may need the screen-sharing visibility option.
- Windows hardware, DPI, multiple displays, and real microphone behavior require separate native checks. See [source checks](docs/rebuild/evidence/T55.md) and [installer checks](docs/rebuild/evidence/T56.md).

## Architecture and development

| Layer | Responsibility |
| --- | --- |
| [CLI](bin/teach-me.mjs) | Argument validation, local client identity, requests, stdout and acknowledgments |
| [Core](src/core) | Lesson state, input and voice turns, permissions, frame visibility and coordinate mapping |
| [Host](src/host) | Loopback server, lesson commands, files, Electron windows, Windows adapters and restricted preload |
| [Shared](src/shared) | Typed messages, runtime validation, appearance and hotkeys |
| [Renderer](src/renderer) | React panel, Studio, shared SVG guides, and a lazily loaded Excalidraw board |

`npm run check` runs planning, project memory, boundaries, lint, formatting, Node tests, type checking, and the production build. For the interactive checks, use a graphical desktop and run these after installing dependencies.

```sh
npm run check
npx playwright-core install chromium
npm run test:studio
npm run test:desktop
npm run smoke
```

`test:studio` can also use a local Chromium executable via `CHROME`. `smoke` rebuilds and runs the desktop tests plus layout, delivery, settings, restart, and platform-specific checks. It opens temporary windows. Use a separate desktop for intrusive tests.

[Project memory](MEMORY.md) · [Task graph](docs/rebuild/tasks.json) · [Decisions](docs/rebuild/DECISIONS.md) · [Third-party notices](THIRD-PARTY-NOTICES.md)
