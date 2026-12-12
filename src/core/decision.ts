// A decision belongs to one request. A late timeout or disconnect must never
// complete a newer request sharing the same UI.
export class Decision<T> {
  private pending: { view: T; resolve: (allowed: boolean) => void } | null = null;
  get view() {
    return this.pending?.view ?? null;
  }
  request(view: T, signal: AbortSignal, changed: () => void) {
    if (signal.aborted) return Promise.resolve(false);
    if (this.pending) throw new Error('已有连接请求待处理');
    return new Promise<boolean>((resolve) => {
      const abort = () => finish(false);
      const timer = setTimeout(abort, 30000);
      const finish = (allowed: boolean) => {
        if (this.pending?.resolve !== finish) return;
        this.pending = null;
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        resolve(allowed);
        changed();
      };
      this.pending = { view, resolve: finish };
      signal.addEventListener('abort', abort, { once: true });
      changed();
    });
  }
  decide(allowed: boolean) {
    this.pending?.resolve(allowed);
  }
}
