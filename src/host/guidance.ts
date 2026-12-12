import { mapGuides } from '../core/scene.ts';
import { validateHtmlArea } from '../core/html.ts';
import type { Guide, Scene, Shot } from '../shared/protocol.ts';
import { HtmlHost } from './html.ts';
import type { FrameIndex } from '../core/frames.ts';

type Display = Pick<Shot, 'bounds' | 'scaleFactor'> & { id: number };

export class Guidance {
  items: Guide[] = [];
  hidden = false;
  readonly html: HtmlHost;
  private generation = 0;
  constructor(changed: (reason: string) => void) {
    this.html = new HtmlHost((reason) => {
      this.items = this.items.filter((g) => g.type !== 'html');
      changed(reason);
    });
  }
  clear() {
    this.generation++;
    this.items = [];
    this.hidden = false;
    this.html.clear();
  }
  toggle() {
    if (!this.items.length) return;
    this.hidden = !this.hidden;
    this.html.visible(!this.hidden);
  }
  async show(scene: Scene, frames: FrameIndex, display: Display) {
    let items = scene.items;
    if (scene.shot !== undefined || items.some((g) => g.type !== 'keys')) {
      const { shot } = frames.find(scene.shot);
      if (shot.scaleFactor !== display.scaleFactor) throw new Error('屏幕缩放已变，请重新 capture');
      items = mapGuides(scene, shot, display.bounds, display.id);
    }
    const html = items.filter((g) => g.type === 'html');
    if (html.length > 1) throw new Error('每个场景最多一段 HTML');
    if (html[0]) validateHtmlArea(html[0].rect, display.bounds);
    const generation = ++this.generation;
    if (html[0]) await this.html.show(html[0], display);
    else this.html.clear();
    if (this.generation !== generation) throw new Error('指引已变更');
    this.items = items;
    this.html.visible(!this.hidden);
    return items.length;
  }
}
