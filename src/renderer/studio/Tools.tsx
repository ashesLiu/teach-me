import {
  MousePointer2,
  MoveUpRight,
  Square,
  ScanEye,
  ListOrdered,
  Type,
  Pencil,
  MousePointerClick,
} from 'lucide-react';
import { toolNames, type Tool } from './model.ts';
export const tools = [
  ['select', MousePointer2, 'V', '拖动标注来调整位置'],
  ['arrow', MoveUpRight, 'A', '拖向要指示的位置'],
  ['box', Square, 'R', '拖出矩形框'],
  ['spotlight', ScanEye, 'S', '拖出需要聚焦的区域'],
  ['step', ListOrdered, 'N', '点击画面添加步骤编号'],
  ['label', Type, 'T', '点击放置文字，再编辑标签'],
  ['click', MousePointerClick, 'C', '点击要标记的位置'],
  ['stroke', Pencil, 'P', '按住画出自由笔迹'],
] as const;

export function Tools({ tool, choose }: { tool: Tool; choose: (t: Tool) => void }) {
  return (
    <div className="studio-tools" role="group" aria-label="标注工具">
      {tools.map(([key, Icon, shortcut]) => (
        <button
          type="button"
          key={key}
          aria-pressed={key === tool}
          title={`${toolNames[key]} (${shortcut})`}
          aria-label={toolNames[key]}
          aria-keyshortcuts={shortcut}
          onClick={() => choose(key)}
        >
          <Icon size={20} />
        </button>
      ))}
    </div>
  );
}
