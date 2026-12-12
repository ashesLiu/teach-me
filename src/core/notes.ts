import type { Message } from '../shared/protocol.ts';

export function lessonNotes(topic: string, messages: readonly Message[]) {
  const title = topic.trim().replace(/[\r\n]+/g, ' ') || '教学笔记';
  return [
    '# ' + title,
    ...messages
      .filter((message) => message.role !== 'notice')
      .map(({ role, text }) => (role === 'agent' ? '## Agent' : '## 我') + '\n\n' + text.trim()),
  ].join('\n\n');
}
