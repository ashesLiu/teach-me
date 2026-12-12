import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronUp,
  ChevronDown,
  GripVertical,
  Minus,
  Settings,
  SquarePen,
  X,
} from 'lucide-react';
import { canContinue } from '../shared/protocol.ts';
import { useHost } from './use-host.ts';
import { useWindowDrag } from './use-window-drag.ts';
import { usePanelMotion } from './use-panel-motion.ts';
import { Composer } from './Composer.tsx';
import { Conversation } from './Conversation.tsx';
import './panel.css';
const phaseLabels = {
  offline: 'Agent 连接待确认，消息会保留',
  ready: '轮到你了',
  waiting: '正在等你回应',
  thinking: 'Agent 正在思考…',
  ended: '这次教学已结束',
};

export function Panel() {
  const { state, failure, perform, act } = useHost();
  const [draft, setDraft] = useState('');
  const [showTools, setShowTools] = useState(false);
  const drag = useWindowDrag('panel-drag', act);
  const spoken = useRef({ key: '', text: '' });
  const [reducedMotion, setReducedMotion] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const panelRef = useRef<HTMLElement>(null);
  const motion = usePanelMotion(state, panelRef, act);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (state)
      act({ type: 'panel-context', hasDraft: !!draft, toolsOpen: showTools, reducedMotion });
  }, [!!state, !!draft, showTools, reducedMotion, act]);

  useEffect(() => {
    const last = state?.messages.findLast((m) => m.role === 'agent');
    const key = `${state?.session?.id}/${last?.id}`;
    const tts = state?.settings.voice.tts;
    if (!tts || !last || state?.session?.phase === 'ended') {
      window.speechSynthesis?.cancel();
      spoken.current = { key, text: last?.text || '' };
      return;
    }
    const old = spoken.current;
    const text =
      old.key === key && last.text.startsWith(old.text)
        ? last.text.slice(old.text.length)
        : last.text;
    spoken.current = { key, text: last.text };
    if (!text || !window.speechSynthesis) return;
    if (old.key !== key) window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }, [state?.messages, state?.settings.voice.tts, state?.session?.id, state?.session?.phase]);
  useEffect(() => {
    if (state?.panelMode !== 'compose') setShowTools(false);
  }, [state?.panelMode]);
  useEffect(() => {
    const el = panelRef.current;
    if (!el || !state) return;
    let frame = 0;
    const report = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        act({
          type: 'resize',
          layoutVersion: state.panelLayoutVersion,
          height: Math.ceil(el.getBoundingClientRect().height) + 2,
          mode: state.panelMode,
        }),
      );
    };
    const observer = new ResizeObserver(report);
    observer.observe(el);
    report();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [!!state, state?.panelMode, state?.panelLayoutVersion, act]);

  const prepare = (textOnly = false) => {
    if (
      !state ||
      state.recovery.active ||
      state.voice.phase !== 'idle' ||
      ['preparing', 'submitting'].includes(state.input.phase)
    )
      return;
    act({ type: 'prepare', textOnly });
  };
  if (!state) return <p className="loading">{failure || '正在连接桌面…'}</p>;
  const active = !!state.session && state.session.phase !== 'ended';
  const recovering = state.recovery.active;
  const voiceLabels = {
    idle: '',
    starting: '正在准备语音…',
    recording: '正在听你说话…',
    transcribing: '正在识别…',
    review: '即将发送，可撤回',
  };

  const title =
    state.recovery.status ||
    (state.voice.phase !== 'idle'
      ? voiceLabels[state.voice.phase]
      : state.connection
        ? '待确认连接'
        : state.capture
          ? '截屏申请'
          : state.input.phase === 'preparing'
            ? '正在准备画面…'
            : state.input.phase === 'submitting'
              ? '正在发送…'
              : state.session
                ? phaseLabels[state.session.phase]
                : 'Teach me, Agent');
  const issue = state.voice.error || state.input.error || failure || state.error;
  const mini = state.panelMode === 'mini';
  return (
    <>
      <div
        className={`panel-frame ${state.panelMode}`}
        style={motion.frameStyle}
        ref={motion.frame}
        aria-hidden="true"
      />
      <section
        ref={panelRef}
        style={{ ...motion.panelStyle, maxHeight: state.panelHeightLimit }}
        className={`panel mode-${state.panelMode} ${state.collapsed ? 'collapsed' : 'expanded'} ${state.panelAnimating ? 'is-switching' : ''} ${recovering ? 'is-recovering' : ''}`}
        onMouseEnter={() => act({ type: 'hover', on: true })}
        onMouseLeave={() => act({ type: 'hover', on: false })}
      >
        <header className="header" title="拖动此处移动面板" {...drag}>
          <span className={`drag-grip ${state.unreadReply ? 'has-unread' : ''}`} aria-hidden="true">
            <GripVertical size={16} />
          </span>
          <button
            className="mini-write icon"
            hidden={!mini}
            disabled={recovering}
            aria-label="开始输入"
            title={
              state.unreadReply
                ? '开始输入 · 有新回复'
                : draft
                  ? `继续草稿（${state.settings.hotkeys.input}）`
                  : `开始输入（${state.settings.hotkeys.input}）`
            }
            onClick={() => prepare()}
          >
            <SquarePen />
          </button>
          <span
            className={`dot ${state.session?.phase || 'offline'}`}
            title={state.session ? phaseLabels[state.session.phase] : '尚未连接 Agent'}
          />
          <p title={title}>{title}</p>
          {!state.collapsed && (
            <button
              className="icon"
              title="设置"
              aria-label="设置"
              disabled={recovering}
              onClick={() => act({ type: 'settings-focus', on: true })}
            >
              <Settings />
            </button>
          )}
          <button
            className={`icon expand-toggle ${state.unreadReply ? 'has-unread' : ''}`}
            aria-label={state.collapsed ? '展开对话' : '收起对话'}
            title={state.collapsed ? '展开对话' : '收起对话'}
            aria-expanded={!state.collapsed}
            disabled={recovering}
            onClick={() => act({ type: 'toggle-expanded' })}
          >
            {state.collapsed ? <ChevronUp /> : <ChevronDown />}
          </button>
          <button
            className="icon minimize-toggle"
            aria-label="收成小胶囊"
            title="收成小胶囊，保留草稿"
            disabled={recovering}
            onClick={() => act({ type: 'panel-mode', mode: 'mini' })}
          >
            <Minus />
          </button>
          <button
            className="icon"
            title={active ? '结束教学' : '关闭应用'}
            aria-label={active ? '结束教学' : '关闭应用'}
            disabled={recovering}
            onClick={() => {
              if (recovering) return;
              act({ type: active ? 'end' : 'quit' });
            }}
          >
            <X />
          </button>
        </header>
        {(state.recovery.status || state.recovery.hotkeyTip || state.recovery.voiceTip) && (
          <div className="recovery-banner">
            {state.recovery.status && (
              <p className="recovery-status" role="status" data-recovery="status">
                {state.recovery.status}
              </p>
            )}
            {state.recovery.hotkeyTip && (
              <p className="recovery-tip" role="status" data-recovery="hotkey">
                {state.recovery.hotkeyTip}
              </p>
            )}
            {state.recovery.voiceTip && (
              <p className="recovery-tip" role="status" data-recovery="voice">
                {state.recovery.voiceTip}
              </p>
            )}
          </div>
        )}

        <Conversation state={state} act={act} perform={perform} />
        {issue && (
          <p className="error" role="alert">
            {issue}
          </p>
        )}
        {!recovering && state.input.phase === 'failed' && (
          <div className="error-actions row">
            <button onClick={() => act({ type: 'cancel' })}>取消</button>
            <button onClick={() => prepare()}>重试</button>
            {state.desktopCapture && (
              <button className="primary" onClick={() => prepare(true)}>
                仅发文字
              </button>
            )}
          </div>
        )}
        {state.voice.phase !== 'idle' && (
          <div className="voice-review" role="status">
            <span>{state.voice.text || voiceLabels[state.voice.phase]}</span>
            <button disabled={recovering} onClick={() => act({ type: 'voice-cancel' })}>
              {state.voice.phase === 'review' ? '撤回' : '取消'}
            </button>
          </div>
        )}
        {!recovering &&
          !state.collapsed &&
          !state.connection &&
          !state.capture &&
          canContinue(state, draft) && (
            <button
              className="offer"
              title={state.settings.hotkeys.continue}
              onClick={() => act({ type: 'continue' })}
            >
              {state.settings.continueText}
              <ArrowUpRight />
            </button>
          )}
        <Composer
          state={state}
          act={act}
          perform={perform}
          prepare={() => prepare()}
          draft={draft}
          setDraft={setDraft}
          tools={showTools}
          setTools={setShowTools}
        />
      </section>
    </>
  );
}
