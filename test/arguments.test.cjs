const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../bin/arguments.mjs');

test('unknown, duplicated and incompatible options fail before any command can deliver', () => {
  for (const args of [
    ['say', 'hello', '--waait', '1'],
    ['show', 'example.json', '--timeout', '2'],
    ['start', '--display', 'abc'],
    ['attach'],
    ['board', 'spare'],
    ['clear', '--all', '--all'],
    ['zoom', '--rect', '-1,1,2,3'],
    ['zoom', '--rect', '0,0,1,0'],
    ['wait', '--timeout', '1.5'],
    ['start', '--client', '  '],
    ['say', ' '],
    ['say', 'x', '--client', 'a', '--client', 'b'],
    ['skill', 'install', '--skills-dir', './skills', '--agent', 'codex'],
  ])
    assert.throws(() => parseCommand(args), args.join(' '));
});
test('literal double-dash messages and options with an equals sign are unambiguous', () => {
  const { command, flags, words } = parseCommand(['say', '--wait', '--timeout=2', '--', '--help']);
  assert.equal(command, 'say');
  assert.equal(flags.wait, true);
  assert.equal(flags.timeout, '2');
  assert.deepEqual(words, ['--help']);
});
