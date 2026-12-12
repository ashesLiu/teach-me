import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Images,
  LoaderCircle,
  Monitor,
  NotebookPen,
  Unplug,
} from 'lucide-react';
import type { Action, Bridge, Snapshot } from '../shared/protocol.ts';
import { useThreadScroll } from './use-thread-scroll.ts';
import { Brand } from './Brand.tsx';

type Props = { state: Snapshot; act: (action: Action) => void; perform: Bridge['perform'] };

function Requests({ state, act }: Omit<Props, 'perform'>) {
  const { capture, connection } = state;
  const screen = state.displays.find((d) => d.id === state.displayId);
  return (
    <>
      {state.selectingDisplay && (
        <div className="request">
          <b>
            <Monitor />
            选择这次教学的屏幕
          </b>
          <div className="display-list">
            {state.displays.map((d) => (
              <button key={d.id} onClick={() => act({ type: 'select-display', id: d.id })}>
                {d.label} · {d.width}×{d.height} · {Math.round(d.scaleFactor * 100)}%
              </button>
            ))}
          </div>
        </div>
      )}
      {connection && (
        <div className="request" role="region" aria-label="连接申请">
          <b>
            <Unplug />
            Agent 请求{connection.kind === 'attach' ? '加入' : '开始'}教学
          </b>
          <p>{connection.topic || '没有提供主题'}</p>
          <div className="row">
            <button onClick={() => act({ type: 'connection-decision', allow: false })}>拒绝</button>
            <button
              className="primary"
              onClick={() => act({ type: 'connection-decision', allow: true })}
            >
              允许连接
            </button>
          </div>
        </div>
      )}
      {capture && (
        <div className="request" role="region" aria-label="截屏申请">
          <b>
            <Camera />
            {capture.phase === 'countdown'
              ? `${capture.remaining} 秒后截屏，可打断`
              : 'Agent 请求查看屏幕'}
          </b>
          {screen && <p>{screen.label} · 将分享整个教学屏幕，请检查是否包含隐私信息。</p>}
          <div className="row">
            {capture.phase === 'countdown' ? (
              <button
                onClick={() =>
                  act({
                    type: 'capture-decision',
                    requestId: capture.requestId,
                    decision: 'interrupt',
                  })
                }
              >
                打断
              </button>
            ) : (
              <>
                <button
                  onClick={() =>
                    act({
                      type: 'capture-decision',
                      requestId: capture.requestId,
                      decision: 'deny',
                    })
                  }
                >
                  拒绝
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    act({
                      type: 'capture-decision',
                      requestId: capture.requestId,
                      decision: 'allow',
                    })
                  }
                >
                  允许截屏
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Welcome({ state, act, perform }: Props) {
  const [copied, setCopied] = useState(false);
  const active = !!state.session && state.session.phase !== 'ended';
  return (
    <div className="empty">
      <Brand />
      <h1>{active ? '想从哪一步开始？' : '先连接你的 Agent'}</h1>
      <p>
        {active
          ? '告诉 Agent 你想学什么。它会给出指引，操作由你完成。'
          : '复制连接说明，发给你正在使用的 Agent。也可以先试试本地标注。'}
      </p>
      {!active && (
        <div className="welcome-actions">
          <button
            className="primary connect-help"
            onClick={async () => {
              try {
                await perform({ type: 'copy-connect' });
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? '已复制连接说明' : '复制连接说明'}
          </button>
          <button onClick={() => act({ type: 'open-studio' })}>
            <Images />
            指引工作台
          </button>
        </div>
      )}
    </div>
  );
}

export function Conversation(props: Props) {
  const { state, act, perform } = props;
  const { messages, session } = state;
  const thread = useThreadScroll(messages, session?.id, !state.collapsed && !state.panelAnimating);
  const [copied, setCopied] = useState<number | null>(null);
  const timer = useRef<number>(0);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  const copy = async (id: number) => {
    if (!session) return;
    try {
      await perform({ type: 'copy-lesson', sessionId: session.id, messageId: id || undefined });
      setCopied(id);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };
  return (
    <div className="panel-details" hidden={state.collapsed}>
      <Requests state={state} act={act} />
      {session && messages.length > 0 && (
        <div className="lesson-title">
          <span title={session.topic}>{session.topic || '当前教学'}</span>
          <button onClick={() => copy(0)} title="将本次教学的文字复制为 Markdown，不包含附件">
            {copied === 0 ? <Check /> : <NotebookPen />}
            {copied === 0 ? '已复制笔记' : '复制笔记'}
          </button>
        </div>
      )}
      <div className="thread-pane">
        <div
          className="thread"
          role="log"
          aria-label="教学记录"
          ref={thread.ref}
          onScroll={thread.onScroll}
          aria-live="polite"
        >
          {!messages.length && <Welcome {...props} key={session?.id} />}
          {messages.map((m) => (
            <article className={`message ${m.role}`} key={m.id}>
              <p>{m.text}</p>
              <div className="message-meta">
                {m.attachmentCount > 0 && (
                  <small>
                    <Images />
                    {m.attachmentCount} 张画面
                  </small>
                )}
                {m.role === 'user' && (
                  <small data-received={m.id <= state.acknowledgedThrough}>
                    {m.id <= state.acknowledgedThrough ? (
                      <>
                        <CheckCheck />
                        已接收
                      </>
                    ) : session?.phase === 'ended' ? (
                      '未确认接收'
                    ) : (
                      <>
                        <Check />
                        待接收
                      </>
                    )}
                  </small>
                )}
                <button
                  aria-label={`复制第 ${m.id} 条消息`}
                  title="复制消息"
                  onClick={() => copy(m.id)}
                >
                  {copied === m.id ? <Check /> : <Copy />}
                </button>
              </div>
            </article>
          ))}
          {session?.phase === 'ended' && !!messages.length && (
            <Welcome {...props} key={session.id} />
          )}
        </div>
        {thread.pending > 0 && (
          <button className="new-messages" onClick={thread.jump}>
            有 {thread.pending} 条新回复 <ArrowDown />
          </button>
        )}
      </div>
      {session?.phase === 'thinking' && (
        <div className="thinking" role="status">
          <LoaderCircle />
          Agent 正在思考…
        </div>
      )}
    </div>
  );
}
