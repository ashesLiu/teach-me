import { desktopCapturer, nativeImage } from 'electron';
import type { Display, BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { FrameIndex, type Frame } from '../core/frames.ts';
import type { Shot } from '../shared/protocol.ts';
import { IMAGE_EDGE } from '../shared/limits.ts';
import { zoomShot } from './zoom.ts';

interface Ports {
  display(): Display;
  protect(on: boolean): void;
  directory(): string;
  cleanupFailed(error: unknown): void;
}

export class Frames {
  readonly index = new FrameIndex();
  private ports: Ports;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(ports: Ports) {
    this.ports = ports;
  }

  private remove(...paths: string[]) {
    for (const file of new Set(paths))
      void fs.rm(file, { force: true }).catch(this.ports.cleanupFailed);
  }
  discard(shot: Shot) {
    const frame = this.index.discard(shot);
    if (frame) this.remove(shot.path, frame.original);
  }
  reset() {
    for (const frame of this.index.reset()) this.remove(frame.shot.path, frame.original);
  }
  private register(frame: Frame, epoch: number, draft: boolean, signal?: AbortSignal) {
    try {
      signal?.throwIfAborted();
      if (draft) this.index.stage(frame, epoch);
      else this.index.share(frame, epoch);
      return frame.shot;
    } catch (e) {
      this.remove(frame.shot.path, frame.original);
      throw e;
    }
  }
  capture(draft: boolean, signal?: AbortSignal) {
    const epoch = this.index.epoch;
    const dir = this.ports.directory();
    const check = () => {
      signal?.throwIfAborted();
      this.index.assertCurrent(epoch);
    };
    const run = async () => {
      check();
      const d = this.ports.display();
      let sources;
      try {
        this.ports.protect(true);
        await delay(35, undefined, { signal });
        check();
        sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: {
            width: Math.round(d.size.width * d.scaleFactor),
            height: Math.round(d.size.height * d.scaleFactor),
          },
        });
      } finally {
        this.ports.protect(false);
      }
      check();
      const raw = sources.find((s) => s.display_id === String(d.id))?.thumbnail;
      if (!raw || raw.isEmpty()) throw new Error('该屏幕无法截取，请更换屏幕或仅发文字');
      const size = raw.getSize();
      const ratio = Math.min(1, IMAGE_EDGE / Math.max(size.width, size.height));
      const image =
        ratio < 1
          ? raw.resize({
              width: Math.max(1, Math.round(size.width * ratio)),
              height: Math.max(1, Math.round(size.height * ratio)),
            })
          : raw;
      const id = this.index.nextId();
      const file = path.join(dir, `${id}.png`);
      const original = raw === image ? file : path.join(dir, `${id}-original.png`);
      const shot: Shot = {
        id,
        path: file,
        ...image.getSize(),
        displayId: d.id,
        bounds: { ...d.bounds },
        scaleFactor: d.scaleFactor,
        at: Date.now(),
      };
      await fs.mkdir(dir, { recursive: true });
      try {
        check();
        await fs.writeFile(file, image.toPNG());
        if (original !== file) await fs.writeFile(original, raw.toPNG());
      } catch (e) {
        this.remove(file, original);
        throw e;
      }
      return this.register({ shot, original }, epoch, draft, signal);
    };
    const task = this.tail.then(run, run);
    this.tail = task;
    return task;
  }

  async zoom(id: string | undefined, rect: [number, number, number, number], signal: AbortSignal) {
    const epoch = this.index.epoch;
    const source = this.index.find(id);
    const frame = await zoomShot(source.shot, source.original, rect, this.index.nextId());
    return this.register(frame, epoch, false, signal);
  }

  async board(overlay: BrowserWindow, boardEpoch: number, check: () => void) {
    const dir = this.ports.directory();
    const data = await overlay.webContents.executeJavaScript(
      `window.companionBoard?.export(${boardEpoch})`,
    );
    check();
    if (
      typeof data !== 'string' ||
      !data.startsWith('data:image/png;base64,') ||
      data.length > 32 * 1024 * 1024
    )
      throw new Error('画板导出失败');
    const png = nativeImage.createFromDataURL(data);
    if (png.isEmpty()) throw new Error('画板导出失败');
    const d = this.ports.display();
    const id = this.index.nextId();
    const file = path.join(dir, `${id}-board.png`);
    await fs.mkdir(dir, { recursive: true });
    try {
      check();
      await fs.writeFile(file, png.toPNG());
      check();
      return {
        id,
        path: file,
        ...png.getSize(),
        displayId: d.id,
        bounds: { ...d.bounds },
        scaleFactor: d.scaleFactor,
        at: Date.now(),
      };
    } catch (e) {
      this.remove(file);
      throw e;
    }
  }
}
