import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameIndex } from '../src/core/frames.ts';
import { CapturePermission } from '../src/core/capture-permission.ts';
import { Decision } from '../src/core/decision.ts';

function frame(id: string) {
  return {
    shot: {
      id,
      path: 'preview.png',
      displayId: 1,
      scaleFactor: 1,
      at: 1,
      width: 10,
      height: 10,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
    },
    original: 'original.png',
  };
}

test('unsubmitted frames stay private until committed, including during concurrent captures', () => {
  const frames = new FrameIndex();
  const draft = frame(frames.nextId());
  frames.stage(draft, frames.epoch);
  assert.deepEqual(frames.recent(), []);
  assert.throws(() => frames.find(draft.shot.id));
  const shared = frame(frames.nextId());
  frames.share(shared, frames.epoch);
  assert.equal(frames.find(), shared);
  frames.commit(draft.shot);
  assert.equal(frames.find(), draft);
  assert.equal(frames.discard(draft.shot), undefined);
  assert.throws(() => frames.commit(draft.shot));
});
test('canceled and stale shots are discarded and ids are never recycled on display changes', () => {
  const frames = new FrameIndex();
  const epoch = frames.epoch;
  const canceled = frame(frames.nextId());
  frames.stage(canceled, epoch);
  assert.equal(frames.discard(canceled.shot), canceled);
  assert.throws(() => frames.commit(canceled.shot));
  const pending = frame(frames.nextId());
  frames.stage(pending, epoch);
  frames.share(frame(frames.nextId()), epoch);
  assert.deepEqual(frames.reset(), [pending]);
  assert.throws(() => frames.find());
  assert.throws(() => frames.stage(pending, epoch));
  assert.throws(() => frames.share(pending, epoch));
  assert.equal(frames.nextId(), 's4');
});

test('lesson countdown updates, interrupts to a fresh explicit decision, and expires closed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = new CapturePermission(() => {});
  const signal = new AbortController().signal;
  const result = gate.request('lesson', signal);
  const id = gate.view!.requestId;
  assert.equal(gate.view?.remaining, 3);
  t.mock.timers.tick(1000);
  assert.equal(gate.view?.remaining, 2);
  gate.decide(id, 'interrupt');
  t.mock.timers.tick(3000);
  assert.equal(gate.view?.phase, 'pending');
  t.mock.timers.tick(57000);
  assert.equal(await result, false);
  assert.equal(gate.view, null);
  const ok = gate.request('lesson', signal);
  for (let i = 0; i < 3; i++) t.mock.timers.tick(1000);
  assert.equal(await ok, true);
});
test('request cancellation detaches its prompt and delayed decisions cannot permit later captures', async () => {
  const gate = new CapturePermission(() => {});
  const controller = new AbortController();
  const promise = gate.request('ask', controller.signal);
  const id = gate.view!.requestId;
  controller.abort();
  assert.equal(await promise, false);
  const next = gate.request('ask', new AbortController().signal);
  gate.decide(id, 'allow');
  assert.notEqual(gate.view?.requestId, id);
  gate.cancel();
  assert.equal(await next, false);
});
test('disconnect settles only its own approval and cannot decide a later one', async () => {
  const decision = new Decision<string>();
  const a = new AbortController();
  const result = decision.request('first', a.signal, () => {});
  decision.decide(true);
  const second = decision.request('second', new AbortController().signal, () => {});
  a.abort();
  assert.equal(await result, true);
  assert.equal(decision.view, 'second');
  decision.decide(false);
  assert.equal(await second, false);
});
