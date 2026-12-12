import { randomUUID } from 'node:crypto';
import type { Settings, Snapshot } from '../shared/protocol.ts';

type Permission = NonNullable<Snapshot['capture']>;
type Pending = {
  view: Permission;
  timer: ReturnType<typeof setTimeout>;
  settle: (allowed: boolean) => void;
};

export class CapturePermission {
  private current: Pending | null = null;
  private changed: () => void;
  constructor(changed: () => void) {
    this.changed = changed;
  }
  get view() {
    return this.current?.view ?? null;
  }

  request(tier: Settings['captureTier'], signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    if (this.current) throw new Error('已有截屏请求');
    if (tier === 'always') return Promise.resolve(true);
    return new Promise((resolve) => {
      const countdown = tier === 'lesson';
      const abort = () => settle(false);
      const settle = (allowed: boolean) => {
        if (this.current !== pending) return;
        clearTimeout(pending.timer);
        signal.removeEventListener('abort', abort);
        this.current = null;
        resolve(allowed);
        this.changed();
      };
      const tick = () => {
        if (this.current !== pending || pending.view.phase !== 'countdown') return;
        if (pending.view.remaining === 1) return settle(true);
        pending.view = { ...pending.view, remaining: pending.view.remaining - 1 };
        pending.timer = setTimeout(tick, 1000);
        this.changed();
      };
      const pending: Pending = {
        view: {
          requestId: randomUUID(),
          phase: countdown ? 'countdown' : 'pending',
          remaining: countdown ? 3 : 0,
        },
        timer: countdown ? setTimeout(tick, 1000) : setTimeout(abort, 60000),
        settle,
      };
      this.current = pending;
      signal.addEventListener('abort', abort, { once: true });
      this.changed();
    });
  }

  decide(id: string, decision: 'allow' | 'deny' | 'interrupt') {
    const pending = this.current;
    if (!pending || pending.view.requestId !== id) return;
    if (decision === 'interrupt') {
      if (pending.view.phase !== 'countdown') return;
      clearTimeout(pending.timer);
      pending.view = { ...pending.view, phase: 'pending', remaining: 0 };
      pending.timer = setTimeout(() => pending.settle(false), 60000);
      this.changed();
    } else pending.settle(decision === 'allow');
  }
  cancel() {
    this.current?.settle(false);
  }
}
