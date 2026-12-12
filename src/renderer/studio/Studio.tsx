import { useEffect, useReducer, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  CircleHelp,
  Copy,
  FileJson,
  ImagePlus,
  Image as ImageIcon,
  Play,
  Minus,
  Plus,
  Trash2,
  Undo2,
  Redo2,
  X,
  MousePointer2,
  RotateCcw,
  Scan,
  PanelRight,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { Brand } from '../Brand.tsx';
import { Artboard } from './Artboard.tsx';
import { tools, Tools } from './Tools.tsx';
import {
  caption,
  example,
  history,
  removeLayer,
  scene,
  toolNames,
  transition,
  updateCaption,
  type Picture,
  type Tool,
  type DocumentState,
} from './model.ts';
import { download, readPicture, pictureBlob } from './files.ts';
import lake from './lake.svg';
import './studio.css';

const practice: Picture = { src: lake, width: 1024, height: 640, name: '暮色湖畔' };
const lessons = [
  '用左侧箭头工具，在图上拖出一根新箭头。',
  '在「教学说明」里写下希望读者完成的动作。',
  '点「预览」查看指引，再导出带标注的图片。',
];

export default function Studio() {
  const [picture, setPicture] = useState(practice);
  const [state, dispatch] = useReducer(transition, example, history);
  const doc = state.current;
  const [tool, setTool] = useState<Tool>('select');
  const [zoom, setZoom] = useState(1);
  const [shot, setShot] = useState('');
  const [status, notify] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [track, setTrack] = useState<number | null>(null);
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 880);
  useEffect(() => {
    const media = matchMedia('(max-width: 880px)');
    const sync = () => setSidebar(!media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<number>(0);
  const input = useRef<HTMLInputElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const label = useRef<HTMLInputElement>(null);
  const say = useRef<HTMLTextAreaElement>(null);
  const editing = useRef(false);
  const layer = doc.items[doc.selected];
  const undo = () => dispatch({ type: 'undo' });
  const redo = () => dispatch({ type: 'redo' });
  const select = (index: number) => dispatch({ type: 'select', index });
  const save = (d: DocumentState) => dispatch({ type: 'commit', doc: d });
  const message = (text: string) => {
    notify(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => notify(''), 3000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(
    () => () => {
      if (picture !== practice) URL.revokeObjectURL(picture.src);
    },
    [picture],
  );
  const changeText = (d: DocumentState) => {
    dispatch({ type: editing.current ? 'replace' : 'commit', doc: d });
    editing.current = true;
  };
  const choose = (t: Tool) => {
    setTool(t);
    if (t !== 'select' && innerWidth <= 880) setSidebar(false);
  };
  const commit = (next: DocumentState) => {
    save(next);
    if (tool === 'label') {
      setSidebar(true);
      requestAnimationFrame(() => label.current?.select());
    }
    if (track === 0 && tool === 'arrow') {
      setTrack(1);
      setSidebar(true);
      requestAnimationFrame(() => say.current?.select());
    }
    if (tool !== 'stroke' && tool !== 'step') setTool('select');
  };
  const remove = (i: number) => save(removeLayer(doc, i));
  const open = async (file?: File) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const next = await readPicture(file);
      if (
        (state.before.length || (picture !== practice && doc.items.length)) &&
        !window.confirm('更换底图会清空当前标注。继续打开？')
      ) {
        URL.revokeObjectURL(next.src);
        return;
      }
      setPicture(next);
      setShot('');
      setZoom(1);
      setPreview(false);
      dispatch({ type: 'reset', doc: { say: '', items: [], selected: -1 } });
      choose('arrow');
      setTrack(null);
      message('图片已打开，拖动鼠标添加箭头');
    } catch (e) {
      message((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const baseName = picture.name.replace(/\.[^.]+$/, '') + '-指引';
  const exportScene = async (copy: boolean) => {
    try {
      const data = JSON.stringify(scene(doc, shot));
      if (copy) await navigator.clipboard.writeText(data);
      else download(new Blob([data], { type: 'application/json' }), baseName + '.json');
      message(copy ? '已复制场景 JSON' : '已生成场景文件');
    } catch (e) {
      message(
        e instanceof DOMException ? '无法访问剪贴板，请下载 JSON 文件' : (e as Error).message,
      );
    }
  };
  const exportImage = async () => {
    if (busy || !image.current || !svg.current) return;
    setBusy(true);
    try {
      const blob = await pictureBlob(image.current, svg.current);
      download(blob, baseName + '.png');
      if (track === 2) {
        setTrack(null);
        message('练习完成，已生成标注图片');
      } else message('已生成标注图片');
    } catch (e) {
      message((e as Error).message || '导出失败，请重试');
    } finally {
      setBusy(false);
    }
  };
  const togglePreview = () => {
    if (!preview && (!doc.say.trim() || !doc.items.length)) {
      message('添加标注和教学说明后即可预览');
      setSidebar(true);
      return;
    }
    setZoom(1);
    setPreview(!preview);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.key === 'Escape') {
        setPreview(false);
        choose('select');
        setTrack(null);
        return;
      }
      if (preview || busy) return;
      const k = e.key.toUpperCase();
      if (e.metaKey || e.ctrlKey) {
        if (k === 'Z') {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if (k === 'Y') {
          e.preventDefault();
          redo();
        } else if (k === 'O') {
          e.preventDefault();
          input.current?.click();
        }
        return;
      }
      if (e.altKey) return;
      const found = tools.find((t) => t[2] === k);
      if (found) choose(found[0]);
      if ((k === 'DELETE' || k === 'BACKSPACE') && layer) remove(doc.selected);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files[0];
      if (file) {
        event.preventDefault();
        void open(file);
      }
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });
  const editField = {
    onBlur: () => {
      editing.current = false;
    },
  };
  const scale = (delta: number) => setZoom((z) => Math.max(0.5, Math.min(3, z + delta)));
  const hint = tools.find((t) => t[0] === tool)![3];
  return (
    <main
      className={`studio ${sidebar ? 'with-sidebar' : ''} ${preview ? 'presenting' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void open(e.dataTransfer.files[0]);
      }}
    >
      <header className="studio-header">
        <div className="studio-logo">
          <Brand />
          <b>Teach me, Agent</b>
          <span>指引工作台</span>
        </div>
        <div className="studio-actions">
          {!preview && (
            <>
              <button
                className="start-practice"
                title="三步上手"
                onClick={() => {
                  setPreview(false);
                  setTrack(0);
                  choose('arrow');
                }}
              >
                <CircleHelp />
                上手练习
              </button>
              <i />
              <button
                title="打开本地图片 (Ctrl+O)"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <ImagePlus />
                打开图片
              </button>
            </>
          )}
          <input
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            ref={input}
            onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button className="outlined" onClick={togglePreview}>
            {preview ? (
              <>
                <ArrowLeft />
                返回编辑
              </>
            ) : (
              <>
                <Play />
                预览
              </>
            )}
          </button>
          <button className="export-button" disabled={busy} onClick={exportImage}>
            <ArrowDownToLine />
            导出图片
          </button>
        </div>
      </header>
      {!preview && <Tools tool={tool} choose={choose} />}
      <section className="workspace" aria-label="标注画布">
        {!preview && (
          <div className="stage-header">
            <div className="filename">
              <ImageIcon />
              <strong>{picture.name}</strong>
              {picture === practice && <span>练习图</span>}
            </div>
            <div className="stage-history">
              <button
                aria-label="撤销"
                title="撤销 (Ctrl+Z)"
                disabled={!state.before.length}
                onClick={undo}
              >
                <Undo2 />
              </button>
              <button
                aria-label="重做"
                title="重做 (Ctrl+Shift+Z)"
                disabled={!state.after.length}
                onClick={redo}
              >
                <Redo2 />
              </button>
              <i />
              <button
                aria-label="切换侧栏"
                title="切换侧栏"
                aria-pressed={sidebar}
                onClick={() => setSidebar(!sidebar)}
              >
                <PanelRight />
              </button>
            </div>
          </div>
        )}
        <Artboard
          doc={doc}
          picture={picture}
          tool={tool}
          zoom={zoom}
          select={select}
          save={commit}
          alert={message}
          image={image}
          svg={svg}
          preview={preview}
        />
        {preview ? (
          <div className="preview-caption">
            <Brand />
            <p>{doc.say}</p>
          </div>
        ) : (
          <div className="stage-footer">
            <span className="dimension">
              {picture.width} × {picture.height} px
            </span>
            <span className="hint">
              <MousePointer2 />
              {hint}
            </span>
            <div className="zoom">
              <button aria-label="缩小" onClick={() => scale(-0.25)} disabled={zoom <= 0.5}>
                <Minus />
              </button>
              <button title="重置视图" onClick={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <button aria-label="放大" onClick={() => scale(0.25)} disabled={zoom >= 3}>
                <Plus />
              </button>
              <i />
              <button title="适应窗口" aria-label="适应窗口" onClick={() => setZoom(1)}>
                <Scan />
              </button>
            </div>
          </div>
        )}
      </section>
      {sidebar && !preview && (
        <aside className="inspector" aria-label="场景编辑">
          <div className="inspector-scroll">
            <section className="script">
              <h2>
                <label htmlFor="lesson">教学说明</label>
                <span>{doc.say.length} / 8000</span>
                <button
                  className="hide-inspector"
                  aria-label="关闭侧栏"
                  onClick={() => setSidebar(false)}
                >
                  <X />
                </button>
              </h2>
              <textarea
                id="lesson"
                ref={say}
                value={doc.say}
                maxLength={8000}
                {...editField}
                onChange={(e) => {
                  changeText({ ...doc, say: e.target.value });
                  if (track === 1 && e.target.value.trim()) setTrack(2);
                }}
                placeholder="写下这一步想让读者做什么…"
              />
            </section>
            <section>
              <h2>
                标注图层 <span>{doc.items.length} / 50</span>
              </h2>
              {doc.items.length === 0 && (
                <p className="studio-tip">在画面上拖动，添加第一处标注。</p>
              )}
              <div className="layers">
                {doc.items.map((g, i) => {
                  const Icon = tools.find((t) => t[0] === g.type)![1];
                  return (
                    <div key={i} className={i === doc.selected ? 'chosen' : ''}>
                      <button
                        className="layer-name"
                        aria-pressed={i === doc.selected}
                        onClick={() => {
                          choose('select');
                          select(i);
                        }}
                      >
                        <Icon />
                        <span>
                          {caption(g) || toolNames[g.type] + (g.type === 'step' ? ' ' + g.n : '')}
                        </span>
                      </button>
                      <button
                        title="删除标注"
                        aria-label={`删除标注 ${i + 1}`}
                        onClick={() => remove(i)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  );
                })}
              </div>
              {layer && caption(layer) !== null && (
                <label className="layer-label">
                  {toolNames[layer.type]}
                  {layer.type === 'label' ? '内容' : '标签'}
                  <input
                    ref={label}
                    value={caption(layer) ?? ''}
                    {...editField}
                    maxLength={layer.type === 'label' ? 500 : 200}
                    placeholder="可选"
                    onChange={(e) => {
                      const items = doc.items.slice();
                      items[doc.selected] = updateCaption(layer, e.target.value);
                      changeText({ ...doc, items });
                    }}
                  />
                </label>
              )}
            </section>
            <details className="scene-options">
              <summary>
                <FileJson />
                场景 JSON
              </summary>
              <label className="layer-label">
                绑定截图编号
                <input
                  value={shot}
                  placeholder="可选，例如 s1"
                  onChange={(e) => setShot(e.target.value.trim())}
                />
              </label>
              <p className="studio-tip">
                用于 tma show。请核对底图与截图编号，留空会使用最近分享的截图。
              </p>
              <button className="outlined" onClick={() => exportScene(false)}>
                <ArrowDownToLine />
                下载 JSON
              </button>
            </details>
          </div>
          <div className="inspector-footer">
            <button className="outlined" onClick={() => exportScene(true)}>
              <Copy />
              复制场景 JSON
            </button>
            <small>
              <Check />
              图片只在本机处理
            </small>
          </div>
        </aside>
      )}
      {track !== null && (
        <div className="practice-note" role="status">
          <b>{track + 1} / 3</b>
          <span>{lessons[track]}</span>
          {track === 2 ? (
            <button
              title="重新练习"
              onClick={() => {
                setPreview(false);
                setTrack(0);
                choose('arrow');
              }}
            >
              <RotateCcw />
            </button>
          ) : (
            <button title="下一步" onClick={() => setTrack(track + 1)}>
              <ArrowRight />
            </button>
          )}
          <button aria-label="结束练习" onClick={() => setTrack(null)}>
            <X />
          </button>
        </div>
      )}
      {dragging && <div className="drop-target">松开以打开本地图片</div>}
      {status && (
        <div role="status" className="studio-toast">
          {status}
        </div>
      )}
    </main>
  );
}
