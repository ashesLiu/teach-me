import { z } from 'zod';
import { setTimeout as delay } from 'node:timers/promises';
import { Session } from '../core/session.ts';
import { Decision } from '../core/decision.ts';
import { CapturePermission } from '../core/capture-permission.ts';
import { parseScene } from '../core/scene.ts';
import type { Scene, Settings, Snapshot } from '../shared/protocol.ts';
import type { Frames } from './frames.ts';
import type { LessonRequest } from './server.ts';

const zoomRect = z.tuple([
  z.number().int().nonnegative(),
  z.number().int().nonnegative(),
  z.number().int().positive(),
  z.number().int().positive(),
]);

interface Ports {
  version: string;
  desktopCapture: boolean;
  frames: Pick<Frames, 'index' | 'capture' | 'zoom'>;
  currentDisplay: () => number;
  displays: () => number[];
  start: (displayId: number, replacing: boolean) => void;
  cancelInput: () => Promise<void>;
  quitting: () => boolean;
  recovering: () => boolean;
  tier: () => Settings['captureTier'];
  board: () => { userElements: number; agentStrokes: number };
  clear: (all: boolean) => void;
  draw: (scene: Scene) => Promise<number>;
  shutdown: () => Promise<void>;
  changed: () => void;
  attention: () => void;
  reply: () => void;
  event: (event: string, detail?: Record<string, number>) => void;
}

export class Lesson {
  current: Session | null = null;
  readonly connection = new Decision<NonNullable<Snapshot['connection']>>();
  readonly display = new Decision<object>();
  readonly permission: CapturePermission;
  private starting = false;
  private launchSecret: string;
  private ports: Ports;
  constructor(ports: Ports, launchSecret: string) {
    this.ports = ports;
    this.launchSecret = launchSecret;
    this.permission = new CapturePermission(() =>
      this.permission.view ? ports.attention() : ports.changed(),
    );
  }
  get summary() {
    const s = this.current;
    return s ? { id: s.id, topic: s.topic, phase: s.phase } : null;
  }
  require() {
    if (!this.current || this.current.phase === 'ended')
      throw new Error('请先让 Agent start 开始一次教学');
    return this.current;
  }
  cancelRequests() {
    this.permission.cancel();
    this.connection.decide(false);
    this.display.decide(false);
  }
  private approval(view: NonNullable<Snapshot['connection']>, signal: AbortSignal) {
    return this.connection.request(view, signal, () =>
      this.connection.view ? this.ports.attention() : this.ports.changed(),
    );
  }
  private async begin({ token, data, signal }: LessonRequest) {
    const p = this.ports;
    const topic = z.string().trim().max(500).default('').parse(data.topic);
    if (this.current && this.current.phase !== 'ended') {
      if (token === this.current.token) return { id: this.current.id, token };
      throw new Error('已有活跃教学，请先结束');
    }
    if (this.starting) throw new Error('已有教学启动请求正在处理');
    const selected = z.number().int().optional().parse(data.displayId);
    this.starting = true;
    try {
      const free = this.launchSecret !== '' && this.launchSecret === data.launchSecret;
      if (!free && !(await this.approval({ kind: 'start', topic }, signal)))
        throw new Error('用户拒绝连接');
      signal.throwIfAborted();
      if (selected === undefined && p.displays().length > 1) {
        const chosen = await this.display.request({}, signal, () =>
          this.display.view ? p.attention() : p.changed(),
        );
        if (!chosen) throw new Error('尚未选择教学屏幕');
      }
      signal.throwIfAborted();
      if (p.quitting() || p.recovering()) throw new Error('应用暂不可用');
      await p.cancelInput();
      signal.throwIfAborted();
      if (p.quitting() || p.recovering()) throw new Error('应用暂不可用');
      const id = selected ?? p.currentDisplay();
      if (!p.displays().includes(id)) throw new Error('指定屏幕不存在');
      p.start(id, this.current !== null);
      this.launchSecret = '';
      this.current = new Session(topic, p.changed);
      p.changed();
      return { id: this.current.id, token: this.current.token };
    } finally {
      this.starting = false;
    }
  }

  async handle(request: LessonRequest): Promise<unknown> {
    const { route, data, signal, token } = request;
    const p = this.ports;
    signal.throwIfAborted();
    if (route === '/status')
      return {
        session: this.summary,
        displayId: p.currentDisplay(),
        version: p.version,
        desktopCapture: p.desktopCapture,
        connected: !!this.current && this.current.phase !== 'ended' && token === this.current.token,
        pending: this.current?.pendingCount ?? 0,
        shots: this.current && token === this.current.token ? p.frames.index.recent() : [],
      };
    if (route === '/stop') {
      await p.shutdown();
      return { ok: true };
    }
    if (p.quitting()) throw new Error('应用正在退出');
    if (p.recovering() && ['/start', '/attach', '/capture'].includes(route))
      throw new Error('面板正在恢复，请稍后重试');
    if (route === '/start') return this.begin(request);
    if (route === '/attach') {
      const requested = this.current;
      if (!requested || data.session !== requested.id || requested.phase === 'ended')
        throw new Error('会话不存在或已结束');
      if (!(await this.approval({ kind: 'attach', topic: requested.topic }, signal)))
        throw new Error('用户拒绝连接');
      signal.throwIfAborted();
      if (this.current !== requested || this.require() !== requested)
        throw new Error('会话已变更，请重新连接');
      return { id: requested.id, token: requested.token };
    }

    if (!this.current || token !== this.current.token)
      throw new Error('需要有效教学连接，请 start 或 attach');
    const active = this.require();
    switch (route) {
      case '/wait': {
        p.event('wait-start');
        const messages = await active.wait(
          z.number().min(1).max(480000).default(480000).parse(data.timeoutMs),
          signal,
        );
        p.event('wait-complete', { messages: messages.length });
        const ended = active.phase === 'ended';
        return { messages, ended, timeout: !messages.length && !ended };
      }
      case '/ack':
        active.ack(z.number().int().parse(data.id));
        return { ok: true };
      case '/say': {
        const text = z
          .string()
          .min(1)
          .max(8000)
          .refine((s) => !!s.trim(), '消息不能为空')
          .parse(data.text);
        if (data.append === true) active.append(text);
        else active.say(text.trim());
        p.reply();
        return { ok: true };
      }
      case '/show': {
        const scene = parseScene(data);
        const drawn = await p.draw(scene);
        active.say(scene.say);
        p.reply();
        return { drawn };
      }
      case '/clear':
        p.clear(data.all === true);
        p.changed();
        return { ok: true };
      case '/capture': {
        const epoch = p.frames.index.epoch;
        if (!(await this.permission.request(p.tier(), signal))) throw new Error('截屏未获允许');
        for (let attempt = 1; ; attempt++) {
          signal.throwIfAborted();
          p.frames.index.assertCurrent(epoch);
          if (this.require() !== active) throw new Error('教学已变更');
          try {
            return { shot: await p.frames.capture(false, signal) };
          } catch (e) {
            if (attempt === 3) throw e;
            await delay(200, undefined, { signal });
          }
        }
      }
      case '/zoom':
        return {
          shot: await p.frames.zoom(
            z.string().optional().parse(data.shot),
            zoomRect.parse(data.rect),
            signal,
          ),
        };
      case '/board': {
        const board = p.board();
        return { ...board, userStrokes: board.userElements };
      }
    }
  }
}
