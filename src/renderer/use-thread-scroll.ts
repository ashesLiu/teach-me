import { useLayoutEffect, useRef, useState } from 'react';
import type { PanelMessage } from '../shared/protocol.ts';

export function useThreadScroll(
  messages: PanelMessage[],
  sessionId: string | undefined,
  visible: boolean,
) {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const readingTop = useRef(0);
  const previous = useRef({ sessionId, count: 0 });
  const [pending, setPending] = useState(0);
  const unread = useRef(new Set<number>());
  const last = messages.at(-1);
  const lastLength = last?.text.length;
  const oldLength = useRef(lastLength);
  const markRead = () => {
    unread.current.clear();
    setPending(0);
  };
  const jump = () => {
    following.current = true;
    markRead();
    const el = ref.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      readingTop.current = el.scrollTop;
    }
  };
  const onScroll = () => {
    const el = ref.current;
    if (!el || !visible || !el.clientHeight) return;
    readingTop.current = el.scrollTop;
    following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 32;
    if (following.current) markRead();
  };
  useLayoutEffect(() => {
    if (previous.current.sessionId !== sessionId || messages.length < previous.current.count) {
      following.current = true;
      readingTop.current = 0;
      previous.current = { sessionId, count: 0 };
      markRead();
    }
    const added = messages.slice(previous.current.count);
    const appended = added.length === 0 && oldLength.current !== lastLength;
    oldLength.current = lastLength;
    previous.current = { sessionId, count: messages.length };
    if (following.current || added.some((m) => m.role === 'user')) {
      following.current = true;
      markRead();
      if (visible) jump();
    } else {
      if (visible && ref.current) ref.current.scrollTop = readingTop.current;
      for (const message of added) if (message.role === 'agent') unread.current.add(message.id);
      if (appended && last?.role === 'agent') unread.current.add(last.id);
      setPending(unread.current.size);
    }
  }, [messages.length, lastLength, sessionId, visible]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !visible) return;
    const observer = new ResizeObserver(() => {
      if (following.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  return { ref, pending, jump, onScroll };
}
