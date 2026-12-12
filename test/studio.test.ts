import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  example,
  history,
  transition,
  scene,
  makeLayer,
  relocate,
  removeLayer,
} from '../src/renderer/studio/model.ts';
import { parseScene } from '../src/core/scene.ts';

test('editor preset and each tool export the same typed scene used by the desktop', () => {
  const items = example.items.slice();
  for (const tool of ['box', 'label', 'arrow', 'stroke', 'step', 'click', 'spotlight'] as const) {
    items.push(
      makeLayer(
        tool,
        [
          [36, 40],
          [10, 2],
        ],
        items,
      )!,
    );
  }
  assert.deepEqual(items[2], { type: 'box', rect: [10, 2, 26, 38] });
  const value = scene({ ...example, items }, 's24');
  assert.deepEqual(parseScene(value), value);
  assert.throws(() => scene(example, 's0'));
  assert.throws(() => scene({ ...example, say: ' ' }, ''));
  assert.throws(() => scene({ ...example, items: [] }, ''));
  assert.equal(makeLayer('arrow', [[12, 20]], items), null);
});
test('moving respects both ends of a shape and leaves the source untouched', () => {
  const g = makeLayer(
    'arrow',
    [
      [20, 30],
      [10, 60],
    ],
    [],
  )!;
  const moved = relocate(g, [20, 30], [-40, 120], { width: 100, height: 100 });
  assert.deepEqual(moved, { type: 'arrow', from: [10, 70], to: [0, 100] });
  assert.deepEqual(g, { type: 'arrow', from: [20, 30], to: [10, 60] });
});
test('history bounds memory, clears redo on edits and renumbers remaining steps', () => {
  let state = history(example);
  for (let i = 0; i < 100; i++)
    state = transition(state, { type: 'commit', doc: { ...example, say: String(i) } });
  assert.equal(state.before.length, 80);
  state = transition(state, { type: 'undo' });
  assert.equal(state.current.say, '98');
  state = transition(state, { type: 'commit', doc: example });
  assert.deepEqual(state.after, []);
  const items = example.items.slice();
  for (let i = 0; i < 3; i++) items.push(makeLayer('step', [[i, i]], items)!);
  const doc = removeLayer({ ...example, items, selected: 4 }, 2);
  assert.equal(doc.selected, 3);
  assert.deepEqual(
    doc.items.filter((i) => i.type === 'step').map((i) => i.n),
    [1, 2],
  );
});
