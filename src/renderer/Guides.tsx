import { useId, type Ref } from 'react';
import type { Guide } from '../shared/protocol.ts';

export type Point = [number, number];
type Size = { width: number; height: number };
const ink = '#ff427b';
const paper = '#fff9fb';
const frame = '#211926';
const clamp = (v: number, max: number) => Math.max(2, Math.min(max, v));
const names = { left: '点击', right: '右键', double: '双击', middle: '中键' };

function Caption({
  x,
  y,
  text,
  area,
  center = false,
}: {
  x: number;
  y: number;
  text: string;
  area: Size;
  center?: boolean;
}) {
  const available = Math.max(20, area.width - 32);
  let length = 0;
  let title = '';
  for (const c of text) {
    const width = c.codePointAt(0)! > 255 ? 16 : 9;
    if (length + width > available - 12) {
      title += '…';
      length += 12;
      break;
    }
    length += width;
    title += c;
  }
  const width = Math.min(available + 20, Math.max(36, length + 22));
  const left = clamp(x - (center ? width / 2 : 0), area.width - width - 3);
  const top = clamp(y - 16, area.height - 35);
  return (
    <g transform={`translate(${left},${top})`}>
      <rect width={width} height="32" fill={frame} stroke={ink} strokeWidth="1.5" rx="9" />
      <text x={width / 2} y="21.5" textAnchor="middle" stroke="none" fill={paper}>
        {title}
      </text>
    </g>
  );
}

function Shape({ guide: g, area, marker }: { guide: Guide; area: Size; marker: string }) {
  switch (g.type) {
    case 'arrow': {
      const [x, y] = g.to;
      const [sx, sy] = g.from ?? [x + (x < 150 ? 124 : -124), y + (y < 110 ? 76 : -76)];
      const ax = clamp(sx, area.width - 3),
        ay = clamp(sy, area.height - 3);
      const d = `M${ax} ${ay} L${x} ${y}`;
      return (
        <>
          <path d={d} stroke={frame} strokeWidth="6" strokeOpacity=".58" />
          <path d={d} markerEnd={marker} />
          {g.label && (
            <Caption area={area} x={ax} y={ay + (ay > y ? 14 : -14)} center text={g.label} />
          )}
        </>
      );
    }
    case 'box':
    case 'spotlight': {
      const [x, y, w, h] = g.rect;
      return (
        <>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx="9"
            stroke={frame}
            strokeOpacity=".65"
            strokeWidth="6"
          />
          <rect x={x} y={y} width={w} height={h} rx="9" />
          {g.type === 'box' && g.label && (
            <Caption area={area} x={x} y={y < 38 ? y + 18 : y - 20} text={g.label} />
          )}
        </>
      );
    }
    case 'label':
      return <Caption area={area} x={g.at[0]} y={g.at[1]} text={g.text} />;
    case 'keys':
      return (
        <Caption
          area={area}
          x={area.width / 2}
          y={area.height * 0.84}
          center
          text={g.keys.join('  +  ')}
        />
      );
    case 'html':
      return null;
    case 'click':
      return (
        <>
          <circle cx={g.at[0]} cy={g.at[1]} r="18" fill={ink} fillOpacity=".2" />
          <circle cx={g.at[0]} cy={g.at[1]} r="6" fill={ink} stroke={paper} strokeWidth="2" />
          <Caption
            area={area}
            x={g.at[0] + 26}
            y={g.at[1] + (area.width - g.at[0] < 110 ? -42 : 0)}
            text={names[g.button]}
          />
        </>
      );
    case 'drag':
      return (
        <>
          <path
            d={`M${g.from.join(' ')} L${g.to.join(' ')}`}
            strokeDasharray="8 6"
            markerEnd={marker}
          />
          <circle cx={g.from[0]} cy={g.from[1]} r="9" fill={frame} />
        </>
      );
    case 'stroke':
    case 'path':
      return (
        <polyline
          points={g.points.map((p) => p.join(',')).join(' ')}
          strokeDasharray={g.type === 'path' ? '8 6' : undefined}
          markerEnd={g.type === 'path' ? marker : undefined}
        />
      );
    case 'step':
      return (
        <>
          <circle cx={g.at[0]} cy={g.at[1]} r="16" fill={ink} stroke={paper} strokeWidth="2" />
          <text x={g.at[0]} y={g.at[1] + 5.5} fill={frame} textAnchor="middle" stroke="none">
            {g.n}
          </text>
          {g.label && (
            <Caption
              area={area}
              x={g.at[0] + 23}
              y={g.at[1] + (area.width - g.at[0] < 120 ? -40 : 0)}
              text={g.label}
            />
          )}
        </>
      );
    case 'scroll':
      return (
        <Caption
          area={area}
          x={g.at[0]}
          y={g.at[1]}
          text={`滚动 ${{ up: '↑', down: '↓', left: '←', right: '→' }[g.direction]}`}
        />
      );
  }
}

// Presentation attributes also travel with the SVG when the studio exports a PNG.
export function Guides({
  items,
  area,
  svgRef,
  editable = false,
}: {
  items: Guide[];
  area: Size;
  svgRef?: Ref<SVGSVGElement>;
  editable?: boolean;
}) {
  const id = useId().replaceAll(':', '');
  const spots = items.filter((g) => g.type === 'spotlight');
  return (
    <svg
      className="guides"
      ref={svgRef}
      viewBox={`0 0 ${area.width} ${area.height}`}
      width={area.width}
      height={area.height}
      fill="none"
      stroke={ink}
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      fontFamily="Segoe UI, Microsoft YaHei UI, sans-serif"
      fontWeight="600"
      fontSize="16"
    >
      <defs>
        <marker
          id={id + 'tip'}
          viewBox="0 0 16 16"
          refX="14"
          refY="8"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M1 1L15 8L1 15L4 8Z" fill={ink} stroke={frame} strokeWidth=".9" />
        </marker>
        {spots.length > 0 && (
          <mask id={id + 'shade'} stroke="none">
            <rect width="100%" height="100%" fill="white" />
            {spots.map(({ rect: [x, y, w, h] }, i) => (
              <rect key={i} x={x} y={y} width={w} height={h} rx="9" fill="black" />
            ))}
          </mask>
        )}
      </defs>
      {spots.length > 0 && (
        <rect
          width="100%"
          height="100%"
          fill="#090b17"
          opacity=".64"
          stroke="none"
          mask={`url(#${id}shade)`}
          pointerEvents="none"
        />
      )}
      {items.map((guide, i) => (
        <g key={i} data-layer={i} pointerEvents={editable ? 'all' : 'none'}>
          <Shape guide={guide} area={area} marker={`url(#${id}tip)`} />
        </g>
      ))}
    </svg>
  );
}
