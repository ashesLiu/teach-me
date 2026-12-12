import { randomUUID } from 'node:crypto';
import type { AgentPhase, Message, Shot } from '../shared/protocol.ts';

// Limit a single response, including JSON escaping, well below the CLI's 16 MiB cap.
export const DELIVERY_BATCH = 64;

export class Session {
  readonly id = randomUUID();
  readonly token = randomUUID();
  phase: AgentPhase = 'ready';
  messages: Message[] = [];
  private sequence = 0;
  private queue: Message[] = [];
  private acknowledged = 0;
  get acknowledgedThrough() {
    return this.acknowledged;
  }
  get pendingCount() {
    return this.queue.length;
  }
  private delivered = 0;
  private clients = new Map<string, Message>();
  private waiter: {
    finish: (value: Message[]) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  topic: string;
  private changed: () => void;
  private now: () => number;
  private activity: number;
  constructor(topic: string, changed: () => void = () => {}, now = Date.now) {
    this.topic = topic;
    this.changed = changed;
    this.now = now;
    this.activity = now();
  }
  refreshConnection() {
    if (this.waiter || this.phase === 'ended' || this.phase === 'offline') return;
    const grace = this.phase === 'thinking' ? 300_000 : 15_000;
    if (this.now() - this.activity >= grace) {
      this.phase = 'offline';
      this.changed();
    }
  }
  get pending() {
    return this.queue.slice();
  }
  say(text: string) {
    if (this.phase === 'ended') throw new Error('教学已结束');
    const m: Message = { id: ++this.sequence, role: 'agent', text, at: this.now(), shots: [] };
    this.messages.push(m);
    this.activity = this.now();
    this.phase = this.waiter ? 'waiting' : 'ready';
    this.changed();
    return m;
  }
  append(text: string) {
    if (this.phase === 'ended') throw new Error('教学已结束');
    const last = this.messages[this.messages.length - 1];
    if (!last || last.role !== 'agent') throw new Error('没有可追加的 Agent 消息');
    if (last.text.length + text.length > 16000) throw new Error('追加后超过单条消息 16000 字上限');
    last.text += text;
    this.activity = this.now();
    this.phase = this.waiter ? 'waiting' : 'ready';
    this.changed();
    return last;
  }
  push(text: string, shots: Shot[], clientId: string) {
    if (this.phase === 'ended') throw new Error('教学已结束');
    const prior = this.clients.get(clientId);
    if (prior) return prior;
    const m: Message = { id: ++this.sequence, role: 'user', text, shots, at: this.now() };
    this.clients.set(clientId, m);
    this.messages.push(m);
    this.queue.push(m);
    if (this.waiter) this.finish(this.batch());
    else this.changed();
    return m;
  }
  private batch() {
    return this.queue.slice(0, DELIVERY_BATCH);
  }
  ack(id: number) {
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      id > this.delivered ||
      this.messages[id - 1]?.role !== 'user'
    )
      throw new Error('不能确认尚未交付的消息');
    if (id <= this.acknowledged) return;
    this.acknowledged = id;
    const cut = this.queue.findIndex((message) => message.id === id);
    this.queue.splice(0, cut + 1);
    this.changed();
  }
  async wait(timeoutMs: number, signal?: AbortSignal): Promise<Message[]> {
    if (this.phase === 'ended') return [];
    if (this.waiter) throw new Error('已有 wait 正在等待');
    if (signal?.aborted) throw new Error('wait aborted');
    this.activity = this.now();
    if (this.queue.length) {
      const messages = this.batch();
      this.markDelivered(messages);
      this.phase = 'thinking';
      this.changed();
      return messages;
    }
    return new Promise((resolve, reject) => {
      const abort = () => {
        if (!this.waiter) return;
        clearTimeout(this.waiter.timer);
        this.waiter = null;
        this.activity = this.now();
        this.phase = 'ready';
        this.changed();
        reject(new Error('wait aborted'));
      };
      this.waiter = {
        finish: (messages) => {
          signal?.removeEventListener('abort', abort);
          resolve(messages);
        },
        timer: setTimeout(() => this.finish([]), timeoutMs),
      };
      signal?.addEventListener('abort', abort, { once: true });
      this.phase = 'waiting';
      this.changed();
    });
  }
  private markDelivered(messages: Message[]) {
    for (const m of messages) this.delivered = Math.max(this.delivered, m.id);
  }
  private finish(messages: Message[]) {
    const waiter = this.waiter;
    if (!waiter) return;
    this.waiter = null;
    clearTimeout(waiter.timer);
    this.markDelivered(messages);
    this.activity = this.now();
    if (this.phase !== 'ended') this.phase = messages.length ? 'thinking' : 'ready';
    waiter.finish(messages);
    this.changed();
  }
  end() {
    this.phase = 'ended';
    if (this.waiter) this.finish([]);
    else this.changed();
  }
}
