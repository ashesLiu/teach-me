import type { Guide, Scene } from '../../shared/protocol.ts';

type Pair = [number, number];
type Drawing = Extract<
  Guide,
  { type: 'box' | 'arrow' | 'label' | 'step' | 'stroke' | 'spotlight' | 'click' }
>;
export type Tool = 'select' | Drawing['type'];
export type Size = { width: number; height: number };
export interface Picture extends Size {
  name: string;
  src: string;
}
export const toolNames = {
  select: '选择与移动',
  arrow: '箭头',
  box: '矩形框',
  spotlight: '聚光',
  step: '步骤',
  label: '文字',
  click: '点击',
  stroke: '画笔',
} satisfies Record<Tool, string>;
export type Layer = Drawing;
export interface DocumentState {
  say: string;
  items: Drawing[];
  selected: number;
}

export const example: DocumentState = {
  say: '先看山间的落日，再沿湖岸向右找到亮灯的小屋。',
  items: [
    { type: 'arrow', from: [338, 112], to: [465, 190], label: '山间落日' },
    { type: 'box', rect: [698, 318, 145, 108], label: '湖畔小屋' },
  ],
  selected: 0,
};

export interface History {
  before: DocumentState[];
  current: DocumentState;
  after: DocumentState[];
}

export function history(current: DocumentState): History {
  return { before: [], current, after: [] };
}
type Change =
  | { type: 'undo' | 'redo' }
  | { type: 'select'; index: number }
  | { type: 'commit' | 'replace' | 'reset'; doc: DocumentState };
export function transition(state: History, change: Change): History {
  const { before, current, after } = state;
  switch (change.type) {
    case 'reset':
      return history(change.doc);
    case 'select':
      return { ...state, current: { ...current, selected: change.index } };
    case 'commit':
      return { before: [...before.slice(-79), current], current: change.doc, after: [] };
    case 'replace':
      return { ...state, current: change.doc, after: [] };
    case 'undo':
      return before.length
        ? { before: before.slice(0, -1), current: before.at(-1)!, after: [current, ...after] }
        : state;
    case 'redo':
      return after.length
        ? { before: [...before, current], current: after[0], after: after.slice(1) }
        : state;
  }
}

export function caption(layer: Drawing) {
  switch (layer.type) {
    case 'label':
      return layer.text;
    case 'step':
    case 'arrow':
    case 'box':
      return layer.label ?? '';
    default:
      return null;
  }
}
export function updateCaption(layer: Drawing, text: string): Drawing {
  if (layer.type === 'label') return { ...layer, text };
  if (layer.type === 'step' || layer.type === 'arrow' || layer.type === 'box')
    return { ...layer, label: text };
  return layer;
}
export function makeLayer(
  tool: Exclude<Tool, 'select'>,
  points: Pair[],
  items: Drawing[],
): Drawing | null {
  const start = points[0],
    end = points.at(-1)!;
  const [x, y] = start;
  const w = Math.abs(x - end[0]),
    h = Math.abs(y - end[1]);
  switch (tool) {
    case 'arrow':
      return Math.hypot(w, h) < 5 ? null : { type: 'arrow', from: start, to: end };
    case 'box':
    case 'spotlight':
      return w < 4 || h < 4
        ? null
        : { type: tool, rect: [Math.min(x, end[0]), Math.min(y, end[1]), w, h] };
    case 'stroke':
      return points.length < 2 ? null : { type: tool, points: points.slice() };
    case 'label':
      return { type: tool, at: end, text: '文字' };
    case 'step':
      return { type: tool, at: end, n: 1 + items.filter((i) => i.type === 'step').length };
    case 'click':
      return { type: tool, at: end, button: 'left' };
  }
}
export function relocate(layer: Drawing, start: Pair, end: Pair, area: Size): Drawing {
  const points: Pair[] =
    'at' in layer
      ? [layer.at]
      : 'points' in layer
        ? layer.points
        : 'rect' in layer
          ? [
              [layer.rect[0], layer.rect[1]],
              [layer.rect[0] + layer.rect[2], layer.rect[1] + layer.rect[3]],
            ]
          : [layer.from ?? layer.to, layer.to];
  const delta = (axis: 0 | 1, max: number) => {
    const values = points.map((p) => p[axis]);
    return Math.min(
      max - Math.max(...values),
      Math.max(-Math.min(...values), end[axis] - start[axis]),
    );
  };
  const dx = delta(0, area.width),
    dy = delta(1, area.height);
  const move = ([x, y]: Pair): Pair => [x + dx, y + dy];
  if ('at' in layer) return { ...layer, at: move(layer.at) };
  if ('points' in layer) return { ...layer, points: layer.points.map(move) };
  if ('rect' in layer) {
    const [x, y, w, h] = layer.rect;
    return { ...layer, rect: [x + dx, y + dy, w, h] };
  }
  return { ...layer, to: move(layer.to), from: layer.from && move(layer.from) };
}
export function removeLayer(doc: DocumentState, index: number) {
  let n = 0;
  const items = doc.items
    .filter((_, i) => i !== index)
    .map((layer) => (layer.type === 'step' ? { ...layer, n: ++n } : layer));
  const next = doc.selected > index ? doc.selected - 1 : doc.selected;
  return { ...doc, items, selected: Math.min(next, items.length - 1) };
}
export function scene(doc: DocumentState, shot: string): Scene {
  if (!doc.say.trim()) throw new Error('请先填写教学说明');
  if (!doc.items.length) throw new Error('请至少添加一个标注');
  if (doc.items.some((g) => g.type === 'label' && !g.text.trim()))
    throw new Error('请填写或移除空文字');
  if (shot && !/^s[1-9]\d*$/.test(shot)) throw new Error('画面编号应为 s 加正整数');
  const data = { say: doc.say.trim(), items: doc.items, ...(shot ? { shot } : {}) };
  if (new TextEncoder().encode(JSON.stringify(data)).length > 512 * 1024)
    throw new Error('场景超过 512 KB，请减少标注或笔迹');
  return data;
}
