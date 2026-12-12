import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  Camera,
  CameraOff,
  Ellipsis,
  Mic,
  PencilLine,
  Images,
} from 'lucide-react';
import type { Action, Bridge, Snapshot } from '../shared/protocol.ts';
import { hasBoard, hasGuides } from '../shared/protocol.ts';
import { useMicrophone } from './use-microphone.ts';

type Props = {
  state: Snapshot;
  act: (a: Action) => void;
  perform: Bridge['perform'];
  prepare: () => void;
  draft: string;
  setDraft: (value: string) => void;
  tools: boolean;
  setTools: (on: boolean) => void;
};

function VoiceButton({
  state,
  act,
  prepare,
  draft,
}: Pick<Props, 'state' | 'act' | 'prepare' | 'draft'>) {
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const release = (cancel: boolean) => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
      if (!cancel) prepare();
    } else if (held.current) {
      held.current = false;
      act({ type: cancel ? 'voice-cancel' : 'voice-stop' });
    }
  };
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const mini = state.panelMode === 'mini';
  const active = state.session && state.session.phase !== 'ended';
  const unavailable = !state.desktopCapture && state.settings.voice.engine === 'system';
  const title = !active
    ? '连接 Agent 后可以说话'
    : unavailable
      ? '请先在设置中配置本地或自定义语音识别'
      : `按住说话，点一下打字（${state.settings.hotkeys.input}）`;
  return (
    <button
      type="button"
      className="tool-icon"
      title={title}
      aria-label="按住说话，点一下打字"
      disabled={
        state.recovery.active ||
        !!draft ||
        (!held.current && !['idle', 'editing'].includes(state.input.phase))
      }
      onPointerDown={(e) => {
        if (e.button !== 0 || timer.current !== null || held.current) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          if (!active) return prepare();
          if (unavailable) return act({ type: 'settings-focus', on: true });
          held.current = true;
          act({ type: 'voice-start' });
        }, 280);
      }}
      onPointerUp={() => release(false)}
      onLostPointerCapture={() => release(true)}
      onPointerCancel={() => release(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          prepare();
        }
      }}
    >
      {mini ? <AudioLines /> : <Mic />}
      <span className="tool-label">{state.voice.phase === 'recording' ? '在听…' : '语音'}</span>
    </button>
  );
}

export function Composer({
  state,
  act,
  perform,
  prepare,
  draft,
  setDraft,
  tools,
  setTools,
}: Props) {
  useMicrophone(state, act);
  const input = useRef<HTMLTextAreaElement>(null);
  const turn = useRef(state.input.turnId);
  const version = useRef(0);
  const [sending, setSending] = useState(false);
  const [attachBoard, setAttachBoard] = useState(true);
  const [excluded, setExcluded] = useState<string | null>(null);
  const mini = state.panelMode === 'mini';
  const editable =
    state.input.phase === 'editing' && state.voice.phase === 'idle' && !state.recovery.active;
  const active = state.session && state.session.phase !== 'ended';
  const withScreen =
    state.screenshotAvailable && excluded !== state.input.turnId && state.settings.attachScreenshot;
  const canSend = editable && !!draft.trim() && !sending && draft.length <= 16000;
  useLayoutEffect(() => {
    turn.current = state.input.turnId;
  }, [state.input.turnId]);
  useEffect(() => {
    setAttachBoard(true);
    setExcluded(null);
  }, [state.session?.id]);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, [draft, state.panelMode, state.panelAnimating, state.panelHeightLimit]);
  useEffect(() => {
    if (editable && !mini && !state.settingsOpen && !state.panelAnimating) input.current?.focus();
  }, [
    editable,
    mini,
    state.input.turnId,
    state.panelMode,
    state.panelAnimating,
    state.settingsOpen,
  ]);
  const submit = async () => {
    const id = state.input.turnId;
    if (!canSend || !id) return;
    const captured = version.current;
    setSending(true);
    try {
      const result = await perform({
        type: 'submit',
        turnId: id,
        text: draft.trim(),
        attachBoard: attachBoard && hasBoard(state),
        attachScreenshot: withScreen,
      });
      // A late completion owns only its submitted version. Recovery may have swallowed the action.
      if (!result.recovery.active && captured === version.current) {
        setDraft('');
        if (!turn.current || turn.current === id) input.current?.blur();
      }
    } catch {
      // useHost displays the rejection. Keep the text and selection for a retry.
    } finally {
      setSending(false);
    }
  };
  const placeholder =
    state.input.phase === 'preparing'
      ? '正在准备画面…'
      : !active
        ? '连接后可以在这里提问'
        : state.collapsed
          ? '问一句…'
          : '输入问题，Shift + Enter 换行';
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <textarea
        hidden={mini}
        ref={input}
        rows={1}
        aria-label="给 Agent 的消息"
        title="Enter 发送，Shift+Enter 换行"
        placeholder={placeholder}
        style={{ maxHeight: Math.max(25, Math.min(120, state.panelHeightLimit - 200)) }}
        value={draft}
        readOnly={!editable}
        onChange={(e) => {
          version.current++;
          setDraft(e.target.value);
        }}
        onPointerDown={(e) => {
          if (!editable) {
            e.preventDefault();
            prepare();
          }
        }}
        onFocus={() => {
          if (['idle', 'failed'].includes(state.input.phase) && state.voice.phase === 'idle')
            prepare();
        }}
        onKeyDown={(e) => {
          if (state.recovery.active) {
            e.preventDefault();
            return;
          }
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            act({ type: 'cancel' });
            input.current?.blur();
          }
        }}
      />
      <div className="tools">
        <VoiceButton state={state} act={act} draft={draft} prepare={prepare} />
        <button
          type="button"
          className="tool-icon"
          aria-label="画板"
          aria-pressed={state.editing}
          disabled={state.recovery.active}
          title={`画板开关（${state.settings.hotkeys.board}）`}
          onClick={() => act({ type: 'edit', on: !state.editing })}
        >
          <PencilLine />
          <span className="tool-label">{state.editing ? '完成画板' : '画板'}</span>
        </button>
        {active && state.screenshotAvailable && editable && (
          <button
            type="button"
            className="tool-icon screen-attachment"
            aria-label="附本轮截图"
            title={withScreen ? '已取图，点击从本条消息中移除' : '本条消息不附屏幕，点击恢复'}
            aria-pressed={withScreen}
            disabled={!state.settings.attachScreenshot}
            onClick={() => setExcluded(withScreen ? state.input.turnId : null)}
          >
            {withScreen ? <Camera /> : <CameraOff />}
            <span className="tool-label">{withScreen ? '附截图' : '不附截图'}</span>
          </button>
        )}
        {state.collapsed && (
          <button
            type="button"
            className="tool-icon"
            aria-label="更多工具"
            disabled={state.recovery.active}
            title="附件、清理与设置"
            aria-expanded={tools}
            onClick={() => setTools(!tools)}
          >
            <Ellipsis />
          </button>
        )}
        {draft.length > 15500 && !state.collapsed && (
          <span className="length" role="status">
            {draft.length} / 16000
          </span>
        )}
        <button
          type="submit"
          className="send"
          disabled={!canSend}
          aria-label="发送"
          title={draft.length > 16000 ? '消息过长，最多 16000 字' : '发送（Enter）'}
        >
          <ArrowUp />
        </button>
      </div>
      <div className="aux-tools" hidden={mini || (state.collapsed && !tools)}>
        {hasBoard(state) && (
          <label className="attach">
            <input
              type="checkbox"
              checked={attachBoard}
              onChange={(e) => setAttachBoard(e.target.checked)}
            />
            附画板
          </label>
        )}
        {state.userBoard.count > 0 && (
          <button type="button" onClick={() => act({ type: 'clear', layer: 'user' })}>
            清笔迹
          </button>
        )}
        {hasGuides(state) && (
          <>
            <button type="button" onClick={() => act({ type: 'clear', layer: 'agent' })}>
              清指引
            </button>
            <button
              type="button"
              title={`指引显隐（${state.settings.hotkeys.guides}）`}
              onClick={() => act({ type: 'toggle-guides' })}
            >
              {state.guidesHidden ? '显示指引' : '隐藏指引'}
            </button>
          </>
        )}
        {state.collapsed && (
          <button type="button" onClick={() => act({ type: 'settings-focus', on: true })}>
            设置
          </button>
        )}
        {state.session && state.session.phase !== 'ended' && (
          <button
            type="button"
            title="打开离线标注工作台"
            onClick={() => act({ type: 'open-studio' })}
          >
            <Images size={14} /> 工作台
          </button>
        )}
      </div>
    </form>
  );
}
