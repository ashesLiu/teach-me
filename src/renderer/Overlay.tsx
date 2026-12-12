import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { EditorBoundary, EditorFailure } from './EditorBoundary.tsx';
import { Guides } from './Guides.tsx';
import { useHost } from './use-host.ts';
import type { BoardExporter } from './UserBoard.tsx';
const UserBoard = lazy(() => import('./UserBoard.tsx'));
declare global {
  interface Window {
    companionBoard?: { export: (epoch: number) => Promise<string> };
    EXCALIDRAW_ASSET_PATH?: string;
  }
}
window.EXCALIDRAW_ASSET_PATH = new URL('./excalidraw-assets/', location.href).href;
export function Overlay() {
  const { state, act, failure } = useHost();
  const [area, setArea] = useState(() => ({ width: innerWidth, height: innerHeight }));
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const resize = () => setArea({ width: innerWidth, height: innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    if (state?.editing) setMounted(true);
  }, [state?.editing]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const userExport = useRef<BoardExporter | null>(null);
  const onExporter = useCallback((exporter: BoardExporter | null) => {
    userExport.current = exporter;
  }, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state) return;
    const scale = devicePixelRatio;
    if (state.guidesHidden || !state.guides.some((g) => g.type === 'stroke')) {
      canvas.width = canvas.height = 0;
      return;
    }
    canvas.width = area.width * scale;
    canvas.height = area.height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.5;
    const draw = (points: [number, number][], color: string) => {
      if (points.length < 2) return;
      ctx.strokeStyle = color;
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
      ctx.stroke();
    };
    if (!state.guidesHidden)
      state.guides.forEach((g) => {
        if (g.type === 'stroke') draw(g.points, '#ff3d7f');
      });
  }, [state?.guides, state?.guidesHidden, area]);
  useEffect(() => {
    if (!state) return;
    const exported = {
      export: async (epoch: number) => {
        if (epoch !== state.userBoard.epoch) throw new Error('画板已变更');
        if (state.userBoard.count && !userExport.current)
          throw new Error('画板正在加载，请稍后重试');
        const canvas = userExport.current
          ? await userExport.current(epoch)
          : document.createElement('canvas');
        const agent = canvasRef.current;
        if (!userExport.current) {
          canvas.width = innerWidth * devicePixelRatio;
          canvas.height = innerHeight * devicePixelRatio;
        }
        if (agent?.width && agent.height) {
          const ctx = canvas.getContext('2d')!;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(agent, 0, 0);
        }
        return canvas.toDataURL('image/png');
      },
    };
    window.companionBoard = exported;
    return () => {
      if (window.companionBoard === exported) delete window.companionBoard;
    };
  }, [state]);
  if (!state) return null;
  return (
    <div className={`overlay ${state.editing ? 'editing' : ''}`}>
      <EditorBoundary
        fallback={
          state.editing ? (
            <EditorFailure name="画板" close={() => act({ type: 'edit', on: false })} />
          ) : null
        }
      >
        <Suspense
          fallback={
            state.editing ? (
              <div className="board-loading">
                正在打开画板…{' '}
                <button onClick={() => act({ type: 'edit', on: false })}>退出画板</button>
              </div>
            ) : null
          }
        >
          {(mounted || state.editing) && (
            <UserBoard state={state} act={act} onExporter={onExporter} />
          )}
        </Suspense>
      </EditorBoundary>
      <canvas data-board ref={canvasRef} />
      {!state.guidesHidden && (
        <Guides area={area} items={state.guides.filter((g) => g.type !== 'stroke')} />
      )}
      {state.editing && failure && <p className="board-error">{failure}</p>}
    </div>
  );
}
