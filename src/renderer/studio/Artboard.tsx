import { useEffect, useRef, useState, type PointerEvent, type Ref } from 'react';
import { Guides, type Point } from '../Guides.tsx';
import { makeLayer, relocate, type Tool, type DocumentState, type Picture } from './model.ts';

type Gesture = { id: number; points: Point[]; index: number; tool: Tool };

export function Artboard({
  doc,
  picture,
  tool,
  zoom,
  select,
  save,
  alert,
  image,
  svg,
  preview,
}: {
  doc: DocumentState;
  picture: Picture;
  tool: Tool;
  zoom: number;
  select: (i: number) => void;
  save: (d: DocumentState) => void;
  alert: (text: string) => void;
  image: Ref<HTMLImageElement>;
  svg: Ref<SVGSVGElement>;
  preview: boolean;
}) {
  const area = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<DocumentState | null>(null);
  const [scale, setScale] = useState(1);
  const { width, height } = picture;
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      setScale(Math.min((r.width - 56) / width, (r.height - 56) / height));
    });
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, [width, height]);
  const cancel = () => {
    gesture.current = null;
    setDraft(null);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(cancel, [picture, tool, preview, doc.items]);
  const toPoint = (e: PointerEvent<HTMLDivElement>): Point => {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * width),
      Math.round(Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) * height),
    ];
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (preview || e.button !== 0 || gesture.current) return;
    const index = Number(
      (e.target as Element).closest('[data-layer]')?.getAttribute('data-layer') ?? -1,
    );
    if (tool === 'select') {
      select(index);
      if (index < 0) return;
    } else if (doc.items.length >= 50) {
      alert('每个场景最多 50 个标注');
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { id: e.pointerId, points: [toPoint(e)], index, tool };
  };
  const draw = (e: PointerEvent<HTMLDivElement>, done = false) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const point = toPoint(e);
    if (g.tool === 'stroke') {
      if (g.points.length < 5000 && g.points.at(-1)!.some((v, i) => v !== point[i]))
        g.points.push(point);
    } else g.points[1] = point;
    const start = g.points[0];
    let result: DocumentState | null = null;
    if (g.tool === 'select') {
      if (start.some((v, i) => v !== point[i])) {
        const items = doc.items.slice();
        items[g.index] = relocate(items[g.index], start, point, picture);
        result = { ...doc, items, selected: g.index };
      }
    } else {
      const layer = makeLayer(g.tool, g.points, doc.items);
      if (layer) result = { ...doc, items: [...doc.items, layer], selected: doc.items.length };
    }
    if (!done) {
      setDraft(result);
      return;
    }
    cancel();
    if (result) save(result);
    else if (g.tool !== 'select') alert('按住鼠标并拖动，画出标注范围');
  };
  return (
    <div ref={area} className="work-area">
      <div className="stage">
        <div
          className="artboard"
          data-tool={preview ? 'preview' : tool}
          style={{
            width: Math.max(1, width * scale * zoom),
            height: Math.max(1, height * scale * zoom),
          }}
          onPointerDown={start}
          onPointerMove={draw}
          onPointerUp={(e) => draw(e, true)}
          onLostPointerCapture={cancel}
          onPointerCancel={cancel}
        >
          <img ref={image} src={picture.src} draggable={false} alt={picture.name} />
          <Guides area={picture} items={(draft ?? doc).items} editable={!preview} svgRef={svg} />
        </div>
      </div>
    </div>
  );
}
