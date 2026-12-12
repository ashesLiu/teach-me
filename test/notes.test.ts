import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonNotes } from '../src/core/notes.ts';
import { Session } from '../src/core/session.ts';
import { actionSchema } from '../src/shared/protocol.ts';

test('notes contain only lesson text in order, with a single title and no attachment metadata', () => {
  const s = new Session('  第一课\r\n开场 ');
  s.say('先试一下');
  s.append('。');
  s.push(
    '第一行\n第二行',
    [
      {
        id: 'private-id',
        path: '/private',
        width: 100,
        height: 100,
        scaleFactor: 1,
        displayId: 1,
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        at: 1,
      },
    ],
    'turn',
  );
  const notes = lessonNotes(s.topic, [
    ...s.messages,
    { role: 'notice', text: 'notice', id: 3, at: 0, shots: [] },
  ]);
  assert.equal(notes, '# 第一课 开场\n\n## Agent\n\n先试一下。\n\n## 我\n\n第一行\n第二行');
  assert.equal(lessonNotes('', []), '# 教学笔记');
});
test('copy actions require a lesson and reject invalid message numbers', () => {
  const sessionId = new Session('').id;
  for (const messageId of [0, 1.2, -1, '1'])
    assert.equal(
      actionSchema.safeParse({ type: 'copy-lesson', sessionId, messageId }).success,
      false,
    );
  assert.equal(actionSchema.safeParse({ type: 'copy-lesson' }).success, false);
  assert.equal(
    actionSchema.safeParse({ type: 'copy-lesson', sessionId, messageId: 1 }).success,
    true,
  );
});
