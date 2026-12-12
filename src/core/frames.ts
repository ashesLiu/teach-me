import type { Shot } from '../shared/protocol.ts';

export type Frame = { shot: Shot; original: string };

// Only explicitly shared frames are addressable by the Agent. A reset invalidates
// work already in flight, including a change away from and back to one screen.
export class FrameIndex {
  private generation = 0;
  private published = new Map<string, Frame>();
  private drafts = new Map<string, Frame>();
  private sequence = 0;
  private latest?: Frame;

  get epoch() {
    return this.generation;
  }
  nextId() {
    return `s${++this.sequence}`;
  }
  assertCurrent(epoch: number) {
    if (epoch !== this.generation) throw new Error('教学或屏幕已变更，画面已作废');
  }
  stage(frame: Frame, epoch: number) {
    this.assertCurrent(epoch);
    this.drafts.set(frame.shot.id, frame);
  }
  share(frame: Frame, epoch: number) {
    this.assertCurrent(epoch);
    this.latest = frame;
    this.published.set(frame.shot.id, frame);
    return frame.shot;
  }
  commit(shot: Shot) {
    const frame = this.drafts.get(shot.id);
    if (!frame || frame.shot !== shot) throw new Error('截图已失效，请重新输入');
    this.drafts.delete(shot.id);
    this.latest = frame;
    this.published.set(shot.id, frame);
  }
  discard(shot: Shot) {
    const frame = this.drafts.get(shot.id);
    if (!frame || frame.shot !== shot) return;
    this.drafts.delete(shot.id);
    return frame;
  }
  find(id?: string) {
    const frame = id === undefined ? this.latest : this.published.get(id);
    if (!frame) throw new Error('截图不存在，请先 capture 或接收用户截图');
    return frame;
  }
  recent() {
    return Array.from(this.published.values())
      .slice(-10)
      .map((frame) => frame.shot);
  }
  reset() {
    this.generation++;
    this.published.clear();
    this.latest = undefined;
    const abandoned = Array.from(this.drafts.values());
    this.drafts.clear();
    return abandoned;
  }
}
