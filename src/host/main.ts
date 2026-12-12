import { profileDirectory } from './profile.ts';
import { lessonNotes } from '../core/notes.ts';
import { app, BrowserWindow, clipboard, globalShortcut, nativeTheme, screen } from 'electron';
import pkg from '../../package.json' with { type: 'json' };
import { startServer } from './server.ts';
import { Lesson } from './lesson.ts';
import { Frames } from './frames.ts';
import { Guidance } from './guidance.ts';
import { bindBridge } from './bridge.ts';
import { Timeline, project, type Role } from './projection.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { defaults, canContinue, hasBoard } from '../shared/protocol.ts';
import { hotkeyActions, hotkeyLabels } from '../shared/hotkeys.ts';
import type { HotkeyAction } from '../shared/hotkeys.ts';
import { resolveScheme, themes } from '../shared/appearance.ts';
import type { Action, Settings, Snapshot } from '../shared/protocol.ts';
import { PanelRecoveryController } from '../core/panel-recovery.ts';
import { InputController } from '../core/input.ts';
import { WindowsAdapter } from './windows.ts';
import { VoiceController } from '../core/voice.ts';
import { SystemSpeech, transcribe } from './speech.ts';
import { pruneSessions, readSettings, saveSettings } from './storage.ts';
import { setWindowInput } from './window-policy.ts';
import { failureMetadata, writeRuntimeEvent } from './runtime-log.ts';
import { panelBounds } from '../core/panel-layout.ts';
import {
  canCompact,
  transitionPanel,
  type PanelActivity,
  type PanelEvent,
  type PanelState,
} from '../core/panel-mode.ts';
import { PanelMotion } from './panel-motion.ts';

app.setName('Teach me, Agent');
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('io.teachme.agent');
app.commandLine.appendSwitch('enable-features', 'AllowWindowCaptureExclusionInRemoteSessions');
app.setPath('userData', profileDirectory());
if (!app.requestSingleInstanceLock()) {
  console.log('应用已在运行，本次启动退出；不会创建第二个窗口。');
  app.exit(0);
}
const home = app.getPath('userData');
const endpointFile = path.join(home, 'endpoint.json');
function runtimeEvent(event: string, detail: Record<string, string | number | boolean> = {}) {
  writeRuntimeEvent(home, event, detail);
}
process.on('uncaughtExceptionMonitor', (error, origin) => {
  runtimeEvent('main-exception', { origin, ...failureMetadata(error) });
});
app.on('second-instance', () => runtimeEvent('second-instance'));
const windows = process.platform === 'win32' ? new WindowsAdapter(runtimeEvent) : null;
const timeline = new Timeline();
let panel: BrowserWindow;
let overlay: BrowserWindow;
let settingsWindow: BrowserWindow;
let studio: BrowserWindow | null = null;
let settings: Settings = { ...defaults };
let displayId: number | null = null;
let hover = false,
  editing = false;
let panelState: PanelState = {
  mode: app.isPackaged && process.argv.includes('--welcome') ? 'conversation' : 'mini',
  unread: false,
};
const panelHeights = { mini: 48, compose: 76, conversation: 420 };
let panelAnimating = false;
let panelMotion: PanelMotion | null = null;
let hasDraft = false,
  toolsOpen = false,
  settingsOpen = false,
  reducedMotion = true;
const panelPositionSchema = z.object({
  version: z.literal(1),
  displayId: z.number().int(),
  right: z.number().finite(),
  bottom: z.number().finite(),
});
let panelPosition: z.infer<typeof panelPositionSchema> | null = null;
let movingPanel = false;
let panelLayoutVersion = 0;
let pointerDrag: {
  id: string;
  bounds: Electron.Rectangle;
  size: { width: number; height: number };
} | null = null;
let settingsDrag: { id: string; bounds: Electron.Rectangle; content: Electron.Rectangle } | null =
  null;
let settingsClientSize: { width: number; height: number } | null = null;
let userBoard = { epoch: 0, count: 0 };
function clearUserBoard() {
  userBoard = { epoch: userBoard.epoch + 1, count: 0 };
}
let error: string | null = null;
let revision = 0;
let lastExternal: string | null = null;
let lastForeground: string | null = null;
const guidance = new Guidance((reason) => {
  if (reason) fail(new Error(reason));
  else broadcast();
});
const systemSpeech = new SystemSpeech();
let pendingAudio: {
  resolve: (value: { data: Uint8Array; mime: string }) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
} | null = null;
let collapseTimer: ReturnType<typeof setTimeout> | null = null;
let fgTimer: ReturnType<typeof setInterval> | null = null;
let quitting = false;
let readyToQuit = false;
let shutdownTask: Promise<void> | null = null;
let runtimeReady = false;
const recovery = new PanelRecoveryController();
let panelRecoveryReady: (() => void) | null = null;
let talkBusy = false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const target = () =>
  screen.getAllDisplays().find((d) => d.id === displayId) || screen.getPrimaryDisplay();
const panelDisplay = () =>
  screen.getAllDisplays().find((d) => d.id === panelPosition?.displayId) || target();

function snapshot(): Snapshot {
  const zoom = panel && !panel.isDestroyed() ? panel.webContents.getZoomFactor() : 1;
  const transition = panelMotion?.transition;
  const cssBounds = (b: { x: number; y: number; width: number; height: number }) => ({
    x: b.x / zoom,
    y: b.y / zoom,
    width: b.width / zoom,
    height: b.height / zoom,
  });
  return {
    panelLayoutVersion,
    panelHeightLimit: panelBounds(560, panelState.mode, panelDisplay().workArea).height / zoom,
    colorScheme: resolveScheme(settings.appearance.mode, nativeTheme.shouldUseDarkColors),
    panelTransition: transition
      ? {
          ...transition,
          width: transition.width / zoom,
          height: transition.height / zoom,
          from: cssBounds(transition.from),
          to: cssBounds(transition.to),
        }
      : null,
    selectingDisplay: !!lesson.display.view,
    voice: voice.state,
    revision,
    session: lesson.summary,
    messages: timeline.project(lesson.current?.messages),
    acknowledgedThrough: lesson.current?.acknowledgedThrough ?? 0,
    screenshotAvailable: input.hasScreenshot,
    desktopCapture: !!windows,
    input: input.state,
    guides: guidance.items,
    guidesHidden: guidance.hidden,
    userBoard,
    editing,
    collapsed: panelState.mode !== 'conversation',
    panelMode: panelState.mode,
    panelAnimating,
    settingsOpen,
    unreadReply: panelState.unread,
    settings,
    capture: lesson.permission.view,
    connection: lesson.connection.view,
    displays: screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: d.label || `屏幕 ${d.id}`,
      width: d.size.width,
      height: d.size.height,
      scaleFactor: d.scaleFactor,
    })),
    displayId: target().id,
    error,
    recovery: recovery.view(),
  };
}
function senderRole(sender: Electron.WebContents): Role {
  if (sender === panel.webContents) return 'panel';
  if (sender === settingsWindow.webContents) return 'settings';
  if (sender === overlay.webContents) return 'overlay';
  throw new Error('unknown sender');
}
let overlayView:
  | Pick<Snapshot, 'guides' | 'guidesHidden' | 'userBoard' | 'editing' | 'colorScheme' | 'settings'>
  | undefined;
function broadcast() {
  revision++;
  if (!app.isReady()) return;
  const state = snapshot();
  for (const w of [panel, overlay, settingsWindow]) {
    if (!w || w.isDestroyed() || w.webContents.isCrashed()) continue;
    const role = senderRole(w.webContents);
    if (role === 'overlay') {
      const { guides, guidesHidden, userBoard, editing, colorScheme, settings } = state;
      const view = { guides, guidesHidden, userBoard, editing, colorScheme, settings };
      if (
        overlayView &&
        (Object.keys(view) as (keyof typeof view)[]).every((key) => overlayView![key] === view[key])
      )
        continue;
      overlayView = view;
    }
    w.webContents.send('companion:state', project(state, role));
  }
}
function fail(e: unknown) {
  error = e instanceof Error ? e.message : String(e);
  if (panelState.mode === 'mini') changePanel('compose');
  broadcast();
}
function ours(handle: string) {
  return BrowserWindow.getAllWindows().some((w) => {
    const b = w.getNativeWindowHandle();
    return (b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0))).toString() === handle;
  });
}
async function foreground() {
  const current = (await windows?.foreground()) ?? null;
  if (current && current !== '0' && !ours(current)) {
    lastExternal = current;
    if (current !== lastForeground && !quitting) {
      if (overlay && !overlay.isDestroyed() && overlay.isVisible() && !overlay.isMinimized())
        overlay.moveTop();
      if (panel && !panel.isDestroyed() && panel.isVisible() && !panel.isMinimized())
        panel.moveTop();
      if (settingsWindow?.isVisible()) settingsWindow.moveTop();
    }
  }
  lastForeground = current;
  return lastExternal;
}
function setBounds(height = panelHeights[panelState.mode], animate = false) {
  if (movingPanel) return;
  const display = panelDisplay();
  const bounds = panelBounds(height, panelState.mode, display.workArea, panelPosition);
  panelMotion?.move(bounds, animate && !reducedMotion);
}
function place() {
  const d = target();
  overlay.setBounds(d.bounds);
  setBounds();
}
function finishPanelMove() {
  movingPanel = false;
  panelLayoutVersion++;
  const bounds = panel.getBounds();
  const display = screen.getDisplayMatching(bounds);
  panelPosition = {
    version: 1,
    displayId: display.id,
    right: bounds.x + bounds.width,
    bottom: bounds.y + bounds.height,
  };
  setBounds();
  const clamped = panel.getBounds();
  panelPosition.right = clamped.x + clamped.width;
  panelPosition.bottom = clamped.y + clamped.height;
  fs.writeFile(path.join(home, 'panel-position.json'), JSON.stringify(panelPosition)).catch((e) =>
    runtimeEvent('panel-position-save-failed', failureMetadata(e)),
  );
  autoCollapse();
}
function panelActivity(): PanelActivity {
  return {
    input: input.state.phase,
    voice: voice.state.phase,
    draft: hasDraft,
    hover,
    focused: !!panel && panel.isFocused(),
    moving: movingPanel,
    tools: toolsOpen,
    settings: settingsOpen,
    board: editing,
    request: !!lesson.permission.view || !!lesson.connection.view || !!lesson.display.view,
    error: !!error || !!input.state.error || !!voice.state.error,
  };
}
function changePanel(event: PanelEvent) {
  const next = transitionPanel(panelState, event, panelActivity());
  const changed = next.mode !== panelState.mode;
  if (changed && movingPanel) {
    pointerDrag = null;
    finishPanelMove();
  }
  panelState = next;
  if (changed) {
    panelLayoutVersion++;
    setBounds(undefined, true);
  }
}
function expand(event: 'reply' | 'attention' = 'attention') {
  changePanel(event);
  broadcast();
  autoCollapse();
}
function autoCollapse() {
  if (collapseTimer) clearTimeout(collapseTimer);
  if (quitting || recovery.isActive) return;
  if (panelState.mode !== 'mini' && canCompact(panelActivity()) && settings.autoCollapseSec > 0) {
    const last = lesson.current?.messages.findLast((m) => m.role === 'agent')?.text || '';
    const readingSeconds =
      panelState.mode === 'conversation' ? Math.min(30, Math.ceil(last.length / 18)) : 0;
    collapseTimer = setTimeout(
      () => {
        changePanel('idle');
        broadcast();
      },
      Math.max(settings.autoCollapseSec, readingSeconds) * 1000,
    );
  }
}
const hotkeyHandlers: Record<HotkeyAction, () => unknown> = {
  input: async () => {
    if (talkBusy) return;
    talkBusy = true;
    const captured = recovery.currentGeneration;
    const stopIfRecovering = () => {
      if (quitting || recovery.isActive || captured !== recovery.currentGeneration) {
        if (recovery.isActive) {
          recovery.interceptTalk();
          presentRecovery();
        }
        return true;
      }
      return false;
    };
    try {
      if (stopIfRecovering()) return;
      if (!windows) {
        await action({ type: 'prepare' });
        return;
      }
      const accelerator = settings.hotkeys.input;
      await wait(280);
      if (stopIfRecovering()) return;
      const held = await windows.talkDown(accelerator);
      if (stopIfRecovering()) return;
      if (!held) {
        await action({ type: 'prepare' });
        return;
      }
      if (!lesson.current || lesson.current.phase === 'ended') {
        await action({ type: 'prepare' });
        return;
      }
      const starting = action({ type: 'voice-start' }).catch((e) => {
        if (!stopIfRecovering()) fail(e);
      });
      try {
        while (await windows.talkDown(accelerator)) {
          if (stopIfRecovering()) return;
          await wait(40);
        }
      } catch (error) {
        if (!stopIfRecovering()) await voice.cancel();
        throw error;
      }
      if (stopIfRecovering()) return;
      await voice.stop();
      await starting;
    } finally {
      talkBusy = false;
    }
  },
  guides: () => action({ type: 'toggle-guides' }),
  board: () => action({ type: 'edit', on: !editing }),
  continue: () => {
    // Same availability as the panel chip: no quick continue while voice is active.
    if (voice.state.phase !== 'idle') return;
    return action({ type: 'continue' });
  },
};
function registerHotkeys(map: Settings['hotkeys']) {
  const unavailable: string[] = [];
  for (const act of hotkeyActions) {
    const key = map[act];
    if (
      !globalShortcut.register(key, () => {
        if (quitting) return;
        if (act === 'input' && recovery.interceptTalk()) {
          presentRecovery();
          return;
        }
        if (recovery.isActive) return;
        const generation = recovery.currentGeneration;
        Promise.resolve(hotkeyHandlers[act]()).catch((e) => {
          if (!quitting && recovery.acceptsCallback(generation)) fail(e);
        });
      })
    )
      unavailable.push(`${key}（${hotkeyLabels[act]}）`);
  }
  if (unavailable.length) throw new Error(`快捷键 ${unavailable.join('、')} 被占用`);
}
function applyCaptureVisibility() {
  for (const window of [panel, overlay, settingsWindow, studio])
    if (window && !window.isDestroyed())
      window.setContentProtection(captureProtected || !settings.showInScreenCapture);
  guidance.html.setCaptureVisible(!captureProtected && settings.showInScreenCapture);
}

let captureProtected = false;
const frames = new Frames({
  display: target,
  directory: () => path.join(home, 'sessions', lesson.require().id, 'shots'),
  protect(on) {
    captureProtected = on;
    applyCaptureVisibility();
  },
  cleanupFailed: (e) => runtimeEvent('frame-cleanup-failed', failureMetadata(e)),
});
const lesson: Lesson = new Lesson(
  {
    version: pkg.version,
    desktopCapture: !!windows,
    frames,
    currentDisplay: () => target().id,
    displays: () => screen.getAllDisplays().map((d) => d.id),
    start: (id, replacing) => {
      if (replacing || target().id !== id) clearUserBoard();
      displayId = id;
      frames.reset();
      guidance.clear();
      error = null;
      place();
    },
    cancelInput: () => input.cancel(),
    quitting: () => quitting,
    recovering: () => recovery.isActive,
    tier: () => {
      if (!windows)
        throw new Error('当前平台不支持排除应用窗口的桌面截图，请使用文字、快捷键指引或画板');
      return settings.captureTier;
    },
    board: () => ({
      userElements: userBoard.count,
      agentStrokes: guidance.items.filter((g) => g.type === 'stroke').length,
    }),
    clear: (all) => {
      guidance.clear();
      if (all) clearUserBoard();
    },
    draw: (scene) => guidance.show(scene, frames.index, target()),
    shutdown: () => shutdown('api-stop'),
    changed: () => {
      broadcast();
      autoCollapse();
    },
    attention: () => expand(),
    reply: () => expand('reply'),
    event: runtimeEvent,
  },
  process.env.TMA_LAUNCH_SECRET || '',
);
delete process.env.TMA_LAUNCH_SECRET;

const input: InputController = new InputController({
  remember: foreground,
  capture: () =>
    windows && settings.attachScreenshot ? frames.capture(true) : Promise.resolve(null),
  discard: (shot) => frames.discard(shot),
  focus: async () => {
    if (quitting || recovery.isActive) return;
    const turn = input.state.turnId;
    await setWindowInput(panel, true, true, windows);
    if (
      quitting ||
      recovery.isActive ||
      settingsOpen ||
      input.state.turnId !== turn ||
      !['preparing', 'editing'].includes(input.state.phase)
    )
      return;
    if (panel.isMinimized()) panel.restore();
    if (!panel.isVisible()) panel.show();
    if (!panel.isFocused()) panel.focus();
    if (!panel.isFocused()) {
      const handle = panel.getNativeWindowHandle();
      await windows?.activate(
        (handle.length >= 8 ? handle.readBigUInt64LE() : BigInt(handle.readUInt32LE())).toString(),
      );
    }
    if (input.state.turnId === turn && panel.isFocused()) panel.webContents.focus();
  },
  restore: async (handle) => {
    // Quitting must not depend on another native focus/style round trip.
    if (quitting || recovery.isActive) return;
    await setWindowInput(panel, false, true, windows);
    if (input.state.phase !== 'idle') return;
    const restored = await windows?.activate(handle);
    if (input.state.phase === 'idle' && panel.isFocused()) panel.blur();
    if (handle && restored === false && input.state.phase === 'idle')
      throw new Error('无法恢复原窗口焦点');
    autoCollapse();
  },
  deliver: async (text, shots, id, attach) => {
    const active = lesson.require();
    const epoch = userBoard.epoch;
    const check = () => {
      if (
        input.state.turnId !== id ||
        input.state.phase !== 'submitting' ||
        lesson.current !== active ||
        active.phase === 'ended'
      )
        throw new Error('输入已取消，附件已作废');
      if (attach && userBoard.epoch !== epoch) throw new Error('画板已变更，请重新发送');
    };
    const includeBoard =
      attach && hasBoard({ userBoard, guides: guidance.items, guidesHidden: guidance.hidden });
    const board = includeBoard ? await frames.board(overlay, epoch, check) : null;
    check();
    if (shots[0]) frames.index.commit(shots[0]);
    active.push(text, board ? [...shots, board] : shots, id);
  },
  changed: () => {
    broadcast();
    autoCollapse();
  },
});
const voice = new VoiceController({
  prepare: async () => {
    lesson.require();
    const id = voice.state.id;
    if (input.state.phase === 'editing') await input.cancel();
    if (voice.state.id !== id) return;
    changePanel('input');
    await input.prepare(false);
  },
  start: async () => {
    if (settings.voice.engine === 'system') {
      const id = voice.state.id;
      await systemSpeech.start((text) => {
        if (voice.state.id === id) voice.live(text);
      });
    }
  },
  stop: async (signal) => {
    if (settings.voice.engine === 'system') return systemSpeech.stop();
    const payload = await new Promise<{ data: Uint8Array; mime: string }>((resolve, reject) => {
      pendingAudio = {
        resolve,
        reject,
        timer: setTimeout(() => {
          pendingAudio = null;
          reject(new Error('没有收到录音，请检查麦克风权限'));
        }, 8000),
      };
    });
    return transcribe(payload.data, payload.mime, settings.voice, path.join(home, 'audio'), signal);
  },
  abort: () => {
    systemSpeech.abort();
    if (pendingAudio) {
      clearTimeout(pendingAudio.timer);
      pendingAudio.reject(new Error('录音已取消'));
      pendingAudio = null;
    }
  },
  submit: async (text) => {
    await input.submit(input.state.turnId!, text, true);
    autoCollapse();
  },
  cancel: () => input.cancel(),
  changed: () => {
    broadcast();
    autoCollapse();
  },
  confirmMs: () => settings.voice.confirmMs,
});

async function action(a: Action) {
  if (quitting && a.type !== 'quit') {
    if (['hover', 'resize', 'panel-motion-end', 'panel-context', 'board-change'].includes(a.type))
      return snapshot();
    throw new Error('应用正在退出');
  }
  // Click, send, cancel, settings, board, and quit must not tear down the process mid-recovery.
  if (recovery.decide(a.type) === 'swallow') return snapshot();
  switch (a.type) {
    case 'prepare':
      error = null;
      if (!lesson.current || lesson.current.phase === 'ended') {
        expand();
        break;
      }
      changePanel('input');
      broadcast();
      if (voice.state.phase !== 'idle') throw new Error('请先完成或撤回语音输入');
      lesson.require();
      await input.prepare(true, a.textOnly);
      break;
    case 'open-studio':
      await openStudio();
      break;
    case 'copy-lesson': {
      const session = lesson.current;
      if (!session || a.sessionId !== session.id) throw new Error('教学已切换，请重新复制');
      if (a.messageId) {
        const message = session.messages[a.messageId - 1];
        if (!message) throw new Error('这条消息已失效');
        clipboard.writeText(message.text);
      } else clipboard.writeText(lessonNotes(session.topic, session.messages));
      break;
    }
    case 'copy-connect': {
      const command =
        app.isPackaged && process.platform === 'win32'
          ? `在 PowerShell 中运行 & '${path.join(path.dirname(process.execPath), 'tma.cmd').replaceAll("'", "''")}' start，后续命令使用相同路径。`
          : `请运行：tma start\n未注册全局命令时可运行：node "${path.join(app.getAppPath(), 'bin', 'teach-me.mjs')}" start`;
      clipboard.writeText(
        `请使用 teach-me 技能连接本机 Teach me, Agent，开始一次教学。\n${command}\n连接后用 wait 等待我的提问，用 say 回复。`,
      );
      break;
    }
    case 'submit':
      error = null;
      await input.submit(
        a.turnId,
        a.text,
        a.attachBoard,
        settings.attachScreenshot && a.attachScreenshot !== false,
      );
      break;
    case 'cancel':
      error = null;
      await input.cancel();
      break;
    case 'continue': {
      if (hasDraft || !canContinue(snapshot(), '')) break;
      const turn = await input.prepare(false);
      await input.submit(turn, settings.continueText, true);
      break;
    }
    case 'toggle-expanded':
      changePanel(panelState.mode === 'conversation' ? 'compose' : 'conversation');
      autoCollapse();
      break;
    case 'panel-mode': {
      const next = transitionPanel(panelState, a.mode, panelActivity());
      if (next.mode === 'mini' && panelState.mode !== 'mini') {
        await input.cancel();
      }
      changePanel(a.mode);
      autoCollapse();
      break;
    }
    case 'panel-context':
      hasDraft = a.hasDraft;
      toolsOpen = a.toolsOpen;
      reducedMotion = a.reducedMotion;
      if (reducedMotion) panelMotion?.finish();
      autoCollapse();
      break;
    case 'panel-motion-end':
      panelMotion?.complete(a.id);
      break;
    case 'hover':
      hover = a.on;
      autoCollapse();
      break;
    case 'resize':
      if (movingPanel || a.mode !== panelState.mode || a.layoutVersion !== panelLayoutVersion)
        break;
      panelHeights[a.mode] =
        a.mode === 'mini'
          ? 48
          : Math.max(
              a.mode === 'conversation' ? 240 : 64,
              Math.min(560, a.height * panel.webContents.getZoomFactor()),
            );
      setBounds(undefined, true);
      break;
    case 'settings-drag': {
      if (!settingsOpen || !settingsWindow.isVisible()) break;
      if (a.phase === 'start') {
        const content = settingsWindow.getContentBounds();
        settingsClientSize ||= { width: content.width, height: content.height };
        settingsDrag = {
          id: a.dragId,
          bounds: settingsWindow.getBounds(),
          content: { ...content, ...settingsClientSize },
        };
      } else if (settingsDrag?.id === a.dragId) {
        const b = settingsWindow.getBounds();
        const next = {
          ...b,
          x: Math.round(settingsDrag.bounds.x + a.dx),
          y: Math.round(settingsDrag.bounds.y + a.dy),
        };
        const area = screen.getDisplayMatching(next).workArea;
        const x = Math.max(area.x, Math.min(next.x, area.x + area.width - b.width));
        const y = Math.max(area.y, Math.min(next.y, area.y + area.height - b.height));
        // Preserve client size: reapplying outer bounds drifts at fractional Windows DPI.
        settingsWindow.setContentBounds({
          ...settingsDrag.content,
          x: settingsDrag.content.x + x - settingsDrag.bounds.x,
          y: settingsDrag.content.y + y - settingsDrag.bounds.y,
        });
        if (a.phase === 'end') settingsDrag = null;
      }
      break;
    }
    case 'panel-drag': {
      if (a.phase === 'start') {
        if (pointerDrag) break;
        movingPanel = true;
        panelLayoutVersion++;
        panelMotion?.finish();
        const bounds = panel.getBounds();
        const intent = panelMotion?.destination || bounds;
        pointerDrag = {
          id: a.dragId,
          bounds,
          size: { width: intent.width, height: intent.height },
        };
        if (collapseTimer) clearTimeout(collapseTimer);
      } else if (pointerDrag?.id === a.dragId) {
        panel.setBounds({
          x: Math.round(pointerDrag.bounds.x + a.dx),
          y: Math.round(pointerDrag.bounds.y + a.dy),
          ...pointerDrag.size,
        });
        if (a.phase === 'end') {
          pointerDrag = null;
          finishPanelMove();
        }
      }
      break;
    }
    case 'toggle-guides':
      guidance.toggle();
      break;
    case 'clear':
      if (a.layer !== 'user') guidance.clear();
      if (a.layer !== 'agent') clearUserBoard();
      break;
    case 'edit':
      editing = a.on;
      if (editing) changePanel('input');
      overlay.setIgnoreMouseEvents(!editing);
      await setWindowInput(overlay, editing, false, windows);
      if (editing) {
        await foreground();
        if (!overlay.isVisible()) overlay.show();
        if (!overlay.isFocused()) overlay.focus();
        if (!overlay.isFocused()) {
          const handle = overlay.getNativeWindowHandle();
          await windows?.activate(
            (handle.length >= 8
              ? handle.readBigUInt64LE()
              : BigInt(handle.readUInt32LE())
            ).toString(),
          );
        }
        if (editing && overlay.isFocused()) overlay.webContents.focus();
      } else {
        await windows?.activate(lastExternal);
      }
      break;
    case 'board-change':
      if (a.epoch !== userBoard.epoch) return snapshot();
      userBoard = { ...userBoard, count: a.count };
      break;
    case 'settings': {
      error = null;
      if (voice.state.phase !== 'idle') await voice.cancel();
      const previousHotkeys = settings.hotkeys;
      const hotkeysChanged = JSON.stringify(a.settings.hotkeys) !== JSON.stringify(previousHotkeys);
      try {
        if (hotkeysChanged) {
          // Register before persisting so occupied keys fail before any write.
          globalShortcut.unregisterAll();
          registerHotkeys(a.settings.hotkeys);
        }
        await saveSettings(home, a.settings);
      } catch (e) {
        if (hotkeysChanged) {
          globalShortcut.unregisterAll();
          try {
            registerHotkeys(previousHotkeys);
          } catch (restore) {
            throw new Error(
              `${(e as Error).message}；恢复原快捷键也失败：${(restore as Error).message}`,
            );
          }
        }
        throw e;
      }
      settings = a.settings;
      settingsWindow.setBackgroundColor(
        themes[settings.appearance.theme][snapshot().colorScheme].bg,
      );
      applyCaptureVisibility();
      autoCollapse();
      break;
    }
    case 'settings-focus':
      if (a.on) {
        if (voice.state.phase !== 'idle') throw new Error('请先完成或撤回语音输入');
        await foreground();
        settingsOpen = true;
        if (collapseTimer) clearTimeout(collapseTimer);
        broadcast();
        settingsWindow.show();
        // A hidden Windows launcher can consume the first native show request.
        if (!settingsWindow.isVisible()) settingsWindow.showInactive();
        settingsWindow.focus();
      } else await closeSettings();
      break;
    case 'capture-decision':
      lesson.permission.decide(a.requestId, a.decision);
      break;
    case 'connection-decision':
      lesson.connection.decide(a.allow);
      break;
    case 'select-display': {
      if (!screen.getAllDisplays().some((d) => d.id === a.id)) throw new Error('屏幕已断开');
      const requested = lesson.display.view;
      await voice.cancel();
      if (quitting || recovery.isActive || lesson.display.view !== requested) return snapshot();
      await input.cancel();
      if (quitting || recovery.isActive || lesson.display.view !== requested) return snapshot();
      if (target().id !== a.id) {
        guidance.clear();
        clearUserBoard();
        lesson.permission.cancel();
        frames.reset();
      }
      displayId = a.id;
      place();
      lesson.display.decide(true);
      break;
    }
    case 'end':
      await voice.cancel();
      lesson.current?.end();
      await input.cancel();
      if (settings.captureTier === 'lesson') settings = { ...settings, captureTier: 'ask' };
      guidance.clear();
      lesson.permission.cancel();
      frames.reset();
      editing = false;
      overlay.setIgnoreMouseEvents(true);
      await setWindowInput(overlay, false, false, windows);
      break;
    case 'quit':
      await shutdown('panel-quit');
      break;
    case 'voice-start':
      lesson.require();
      if (hasDraft) throw new Error('先发送文字草稿，再按住说话');
      if (!windows && settings.voice.engine === 'system')
        throw new Error('请在设置中选择本地程序或自定义语音识别');
      if (!['editing', 'idle'].includes(input.state.phase))
        throw new Error('请先发送或取消文字输入');
      await voice.start();
      break;
    case 'voice-stop':
      await voice.stop();
      break;
    case 'voice-cancel':
      await voice.cancel();
      break;
    case 'voice-audio':
      if (a.id !== voice.state.id || voice.state.phase !== 'transcribing' || !pendingAudio)
        throw new Error('录音已失效');
      clearTimeout(pendingAudio.timer);
      pendingAudio.resolve({ data: a.data, mime: a.mime });
      pendingAudio = null;
      break;
    case 'voice-error':
      if (a.id === voice.state.id) await voice.fail(a.error);
      break;
  }
  broadcast();
  return snapshot();
}

function shutdown(reason: string, exitCode = 0): Promise<void> {
  if (shutdownTask) return shutdownTask;
  quitting = true;
  runtimeEvent('shutdown', { reason });
  // A stuck OS/file operation must not leave an uncloseable single-instance lock.
  const deadline = setTimeout(() => {
    runtimeEvent('shutdown-timeout');
    windows?.dispose();
    app.exit(1);
  }, 5000);
  app.once('will-quit', () => clearTimeout(deadline));
  const cleanup = async (step: string, run: () => unknown) => {
    try {
      await run();
    } catch (e) {
      runtimeEvent('shutdown-cleanup-failed', { step, ...failureMetadata(e) });
    }
  };
  shutdownTask = (async () => {
    await cleanup('motion', () => panelMotion?.dispose());
    await cleanup('html', () => guidance.clear());
    // Settle consumers before any asynchronous native or filesystem cleanup.
    await cleanup('session', () => lesson.current?.end());
    await cleanup('requests', () => {
      lesson.cancelRequests();
      frames.reset();
    });
    await cleanup('voice', () => voice.cancel());
    await cleanup('input', () => input.cancel());
    await cleanup('endpoint', () => fs.rm(endpointFile, { force: true }));
    // Let an API stop response flush before closing windows and the HTTP server.
    setTimeout(() => {
      readyToQuit = true;
      if (exitCode) {
        windows?.dispose();
        app.exit(exitCode);
      } else app.quit();
    }, 100);
  })();
  return shutdownTask;
}

async function loadWindow(w: BrowserWindow, mode: string) {
  if (!app.isPackaged && process.env.TMA_DEV_URL)
    await w.loadURL(`${process.env.TMA_DEV_URL}?mode=${mode}`);
  else await w.loadFile(path.join(__dirname, '../ui/index.html'), { query: { mode } });
}
async function openStudio() {
  if (studio && !studio.isDestroyed()) {
    if (studio.isMinimized()) studio.restore();
    studio.show();
    return;
  }
  const { width, height } = panelDisplay().workArea;
  const window = new BrowserWindow({
    title: 'Teach me, Agent · 指引工作台',
    width: Math.min(1280, width),
    height: Math.min(840, height),
    minWidth: Math.min(390, width),
    minHeight: Math.min(400, height),
    show: false,
    backgroundColor: '#15161c',
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
  });
  studio = window;
  window.setMenu(null);
  window.setContentProtection(captureProtected || !settings.showInScreenCapture);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e) => e.preventDefault());
  window.once('closed', () => {
    if (studio === window) studio = null;
  });
  try {
    await loadWindow(window, 'studio');
    if (!window.isDestroyed()) window.show();
  } catch (e) {
    if (!window.isDestroyed()) window.destroy();
    throw e;
  }
}
function presentRecovery() {
  if (panel && !panel.isDestroyed() && recovery.isActive) {
    const view = recovery.view();
    const lines = [view.status, view.hotkeyTip, view.voiceTip].filter(Boolean).length;
    panelState = { mode: 'compose', unread: panelState.unread };
    panelHeights.compose = Math.max(76, 96 + lines * 22);
    setBounds();
  }
  broadcast();
}
async function recoverPanel() {
  if (quitting) return;
  const voiceLive = voice.state.phase !== 'idle';
  if (recovery.begin(voiceLive) === 'exhausted') {
    error = recovery.view().status;
    runtimeEvent('panel-recovery-exhausted');
    presentRecovery();
    await voice.cancel();
    await shutdown('panel-recovery-exhausted', 1);
    return;
  }
  const generation = recovery.currentGeneration;
  runtimeEvent('panel-recovery-start');
  const deadline = setTimeout(() => {
    if (!recovery.fail(generation)) return;
    error = recovery.view().status;
    runtimeEvent('panel-recovery-timeout');
    presentRecovery();
    void shutdown('panel-recovery-timeout', 1);
  }, 10000);
  try {
    // A crashed UI cannot consent or complete an input. Keep committed Session data.
    // Cancel a live recording without submitting it; the interrupted copy is already on the snapshot.
    lesson.cancelRequests();
    await voice.cancel();
    await input.cancel();
    if (quitting) return;
    panelMotion?.finish();
    movingPanel = false;
    pointerDrag = null;
    hasDraft = false;
    toolsOpen = false;
    hover = false;
    panelLayoutVersion++;
    error = null;
    await setWindowInput(panel, false, true, windows);
    if (quitting) return;
    presentRecovery();
    const ready = new Promise<void>((resolve) => {
      panelRecoveryReady = () => resolve();
    });
    await loadWindow(panel, 'panel');
    await ready;
    if (quitting || !recovery.complete(generation)) return;
    panelHeights.compose = 76;
    error = '面板已恢复。未发送的草稿或录音可能丢失，请重新输入。';
    setBounds();
    panel.showInactive();
    broadcast();
    runtimeEvent('panel-recovery-complete');
  } catch (e) {
    if (recovery.fail(generation)) error = recovery.view().status;
    runtimeEvent('panel-recovery-failed', failureMetadata(e));
    presentRecovery();
    await shutdown('panel-recovery-failed', 1);
  } finally {
    clearTimeout(deadline);
    panelRecoveryReady = null;
  }
}
async function closeSettings() {
  settingsDrag = null;
  const focused = settingsWindow.isFocused();
  settingsOpen = false;
  settingsWindow.hide();
  broadcast();
  if (focused && input.state.phase === 'editing') {
    panel.focus();
    panel.webContents.focus();
  } else if (focused && input.state.phase === 'idle') await windows?.activate(lastExternal);
  autoCollapse();
}
app
  .whenReady()
  .then(async () => {
    await fs.mkdir(home, { recursive: true });
    runtimeEvent('startup');
    await pruneSessions(home, 7);
    settings = await readSettings(home);
    try {
      panelPosition = panelPositionSchema.parse(
        JSON.parse(await fs.readFile(path.join(home, 'panel-position.json'), 'utf8')),
      );
    } catch {
      panelPosition = null;
    }
    const preferences = {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    };
    panel = new BrowserWindow({
      title: 'Teach me, Agent',
      width: 120,
      height: 48,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      focusable: true,
      minimizable: false,
      skipTaskbar: false,
      alwaysOnTop: true,
      webPreferences: { ...preferences, backgroundThrottling: false },
    });
    panelMotion = new PanelMotion(panel, (active) => {
      panelAnimating = active;
      broadcast();
    });
    panel.on('blur', () => autoCollapse());
    overlay = new BrowserWindow({
      title: 'Teach me Overlay',
      ...target().bounds,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      focusable: true,
      minimizable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: preferences,
    });
    const area = screen.getDisplayMatching(panel.getBounds()).workArea;
    const settingsWidth = Math.min(640, area.width);
    const settingsHeight = Math.min(680, area.height);
    settingsWindow = new BrowserWindow({
      title: 'Teach me, Agent · 设置',
      frame: false,
      modal: false,
      x: Math.round(area.x + (area.width - settingsWidth) / 2),
      y: Math.round(area.y + (area.height - settingsHeight) / 2),
      width: settingsWidth,
      height: settingsHeight,
      minWidth: Math.min(440, settingsWidth),
      minHeight: Math.min(420, settingsHeight),
      show: false,
      backgroundColor: themes[settings.appearance.theme][snapshot().colorScheme].bg,
      minimizable: false,
      maximizable: false,
      alwaysOnTop: true,
      webPreferences: preferences,
    });
    settingsWindow.setMenu(null);
    let manualSettingsResize = false;
    settingsWindow.on('will-resize', () => {
      manualSettingsResize = true;
    });
    settingsWindow.on('resized', () => {
      if (!manualSettingsResize) return;
      manualSettingsResize = false;
      const { width, height } = settingsWindow.getContentBounds();
      settingsClientSize = { width, height };
    });
    nativeTheme.on('updated', () => {
      if (settings.appearance.mode === 'system' && !quitting) {
        settingsWindow.setBackgroundColor(
          themes[settings.appearance.theme][snapshot().colorScheme].bg,
        );
        broadcast();
      }
    });
    settingsWindow.on('close', (event) => {
      if (quitting) return;
      event.preventDefault();
      closeSettings().catch(fail);
    });
    for (const w of [panel, overlay, settingsWindow]) {
      w.setContentProtection(!settings.showInScreenCapture);
      w.setAlwaysOnTop(true, 'screen-saver');
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (e) => e.preventDefault());
    }
    await setWindowInput(panel, false, true, windows);
    await setWindowInput(overlay, false, false, windows);
    panel.on('show', () => panel.setSkipTaskbar(false));
    overlay.on('show', () => overlay.setSkipTaskbar(true));
    for (const [role, window] of [
      ['panel', panel],
      ['overlay', overlay],
      ['settings', settingsWindow],
    ] as const) {
      const log = (event: string) => () =>
        runtimeEvent(`window-${event}`, {
          role,
          visible: window.isVisible(),
          minimized: window.isMinimized(),
        });
      window.on('show', log('show'));
      window.on('hide', log('hide'));
      window.on('minimize', log('minimize'));
      window.on('restore', log('restore'));
      window.on('focus', log('focus'));
      window.on('blur', log('blur'));
    }
    overlay.setIgnoreMouseEvents(true);
    overlay.on('focus', () => {
      if (editing) overlay.webContents.focus();
    });
    applyCaptureVisibility();
    place();
    bindBridge({
      senderRole,
      snapshot,
      action,
      ready: () => panelRecoveryReady?.(),
      generation: () => recovery.currentGeneration,
      failed: (e, generation) => {
        if (!quitting && recovery.acceptsCallback(generation)) fail(e);
      },
    });
    await Promise.all([
      loadWindow(panel, 'panel'),
      loadWindow(overlay, 'overlay'),
      loadWindow(settingsWindow, 'settings'),
    ]);
    overlay.showInactive();
    panel.showInactive();
    await startServer(endpointFile, (req) => lesson.handle(req));
    let checking = false;
    fgTimer = setInterval(() => {
      lesson.current?.refreshConnection();
      if (windows && !checking) {
        checking = true;
        foreground()
          .catch(() => {})
          .finally(() => {
            checking = false;
          });
      }
    }, 150);
    try {
      registerHotkeys(settings.hotkeys);
    } catch (e) {
      fail(e);
    }
    screen.on('display-removed', () => {
      if (displayId !== null && !screen.getAllDisplays().some((d) => d.id === displayId)) {
        displayId = null;
        guidance.clear();
        clearUserBoard();
        frames.reset();
        lesson.permission.cancel();
        if (voice.state.phase !== 'idle') voice.cancel().catch(fail);
        input.cancel().catch(fail);
        fail(new Error('教学屏幕断开，请重新选屏'));
      }
      place();
      broadcast();
    });
    screen.on('display-metrics-changed', (_event, display, metrics) => {
      if (display.id === target().id && metrics.some((key) => key !== 'workArea')) {
        guidance.clear();
        clearUserBoard();
        frames.reset();
        lesson.permission.cancel();
        if (voice.state.phase !== 'idle') voice.cancel().catch(fail);
        else if (input.state.phase !== 'idle') input.cancel().catch(fail);
      }
      place();
      broadcast();
    });
    panel.on('close', (e) => {
      if (!readyToQuit) {
        e.preventDefault();
        if (quitting || recovery.isActive) return;
        shutdown('native-window-close').catch(fail);
      }
    });
    broadcast();
    runtimeReady = true;
  })
  .catch((e) => {
    runtimeEvent('startup-failed', failureMetadata(e));
    console.error(e);
    app.exit(1);
  });
app.on('window-all-closed', () => {
  runtimeEvent('window-all-closed');
  app.quit();
});
app.on('before-quit', (event) => {
  runtimeEvent('before-quit', { requested: quitting });
  if (!readyToQuit) {
    event.preventDefault();
    if (!quitting) void shutdown('app-quit');
  }
});
app.on('quit', (_event, exitCode) => runtimeEvent('quit', { exitCode }));
app.on('will-quit', () => {
  runtimeEvent('will-quit');
  globalShortcut.unregisterAll();
  windows?.dispose();
  if (fgTimer) clearInterval(fgTimer);
  if (collapseTimer) clearTimeout(collapseTimer);
});
app.on('render-process-gone', (_event, contents, details) => {
  const role =
    panel?.webContents === contents
      ? 'panel'
      : overlay?.webContents === contents
        ? 'overlay'
        : settingsWindow?.webContents === contents
          ? 'settings'
          : 'html';
  runtimeEvent('renderer-exit', { role, reason: details.reason, exitCode: details.exitCode });
  if (role === 'panel' && runtimeReady && !quitting) void recoverPanel();
});
app.on('child-process-gone', (_event, details) => {
  runtimeEvent('child-exit', {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
  });
});
