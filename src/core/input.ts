import { randomUUID } from 'node:crypto';
import type { Shot, Snapshot } from '../shared/protocol.ts';
type InputState = Snapshot['input'];
interface Ports {
  remember(): Promise<string | null>;
  capture(): Promise<Shot | null>;
  discard?(shot: Shot): void;
  focus(): Promise<void>;
  restore(handle: string | null): Promise<void>;
  deliver(text: string, shots: Shot[], clientId: string, attachBoard: boolean): Promise<void>;
  changed(): void;
}
export class InputController {
  state: InputState = { phase: 'idle', turnId: null, error: null };
  private generation = 0;
  private shot: Shot | null = null;
  private original: string | null = null;
  private ports: Ports;
  private preparation: Promise<string> | null = null;
  private focusRequested = false;
  constructor(ports: Ports) {
    this.ports = ports;
  }
  get hasScreenshot() {
    return this.shot !== null;
  }
  async prepare(focus = true, textOnly = false): Promise<string> {
    if (this.state.phase === 'editing') {
      const id = this.state.turnId!;
      if (focus) await this.ports.focus();
      return id;
    }
    if (this.state.phase === 'preparing' && this.preparation) {
      this.focusRequested ||= focus;
      return this.preparation;
    }
    if (this.state.phase === 'submitting') throw new Error('输入仍在处理中');
    this.focusRequested = focus;
    const preparation = this.begin(textOnly);
    this.preparation = preparation;
    try {
      return await preparation;
    } finally {
      if (this.preparation === preparation) this.preparation = null;
    }
  }
  private async begin(textOnly: boolean): Promise<string> {
    const gen = ++this.generation;
    const id = randomUUID();
    this.state = { phase: 'preparing', turnId: id, error: null };
    this.shot = null;
    this.ports.changed();
    try {
      const original = await this.ports.remember();
      if (gen !== this.generation) throw new Error('输入已取消');
      this.original = original;
      const shot = textOnly ? null : await this.ports.capture();
      if (gen !== this.generation) {
        if (shot) this.ports.discard?.(shot);
        throw new Error('输入已取消');
      }
      this.shot = shot;
      if (this.focusRequested) await this.ports.focus();
      if (gen !== this.generation) throw new Error('输入已取消');
      this.state = { phase: 'editing', turnId: id, error: null };
      this.ports.changed();
      return id;
    } catch (e) {
      if (gen === this.generation) {
        this.discardShot();
        this.state = { phase: 'failed', turnId: id, error: String((e as Error).message) };
        this.ports.changed();
      }
      throw e;
    }
  }
  async submit(id: string, text: string, attachBoard: boolean, attachScreenshot = true) {
    if (this.state.phase !== 'editing' || id !== this.state.turnId)
      throw new Error('输入已失效，请重新开始');
    const gen = this.generation;
    const original = this.original;
    this.state = { phase: 'submitting', turnId: id, error: null };
    this.ports.changed();
    try {
      await this.ports.deliver(
        text,
        this.shot && attachScreenshot ? [this.shot] : [],
        id,
        attachBoard,
      );
    } catch (e) {
      if (gen === this.generation) {
        this.state = { phase: 'editing', turnId: id, error: (e as Error).message };
        this.ports.changed();
      }
      throw e;
    }
    if (gen !== this.generation) return;
    if (!attachScreenshot) this.discardShot();
    this.reset();
    try {
      await this.ports.restore(original);
    } catch {
      // Delivery is committed. Reopening this id would silently deduplicate an edited retry.
      if (gen === this.generation && this.state.phase === 'idle') {
        this.state = {
          ...this.state,
          error: '消息已发送，但未能恢复原窗口焦点。可以继续输入。',
        };
        this.ports.changed();
      }
    }
  }
  async cancel() {
    const original = this.original;
    ++this.generation;
    this.discardShot();
    this.reset();
    await this.ports.restore(original);
  }
  private discardShot() {
    if (this.shot) this.ports.discard?.(this.shot);
    this.shot = null;
  }
  private reset() {
    this.original = null;
    this.shot = null;
    this.state = { phase: 'idle', turnId: null, error: null };
    this.ports.changed();
  }
}
