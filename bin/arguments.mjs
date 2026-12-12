import { parseArgs } from 'node:util';

const commands = {
  help: [],
  version: [],
  protocol: [],
  doctor: ['client'],
  skill: ['skills-dir', 'agent'],
  'install-skill': ['skills-dir', 'agent'],
  start: ['topic', 'client', 'display'],
  attach: ['session', 'client'],
  wait: ['client', 'timeout'],
  say: ['client', 'append', 'wait', 'timeout'],
  show: ['client', 'wait', 'timeout'],
  zoom: ['client', 'rect', 'shot'],
  clear: ['client', 'all'],
  capture: ['client'],
  board: ['client'],
  status: ['client'],
  stop: ['client'],
};

export function parseCommand(argv) {
  const [first = 'help', ...args] = argv;
  const optionsEnd = args.indexOf('--');
  const options = optionsEnd < 0 ? args : args.slice(0, optionsEnd);
  const command =
    ['-h', '--help'].includes(first) || options.includes('--help') || options.includes('-h')
      ? 'help'
      : ['-v', '--version'].includes(first) || options.includes('--version')
        ? 'version'
        : first;
  if (!Object.hasOwn(commands, command))
    throw new Error(`未知命令：${command}。运行 tma help 查看用法`);
  if (command === 'help' || command === 'version') return { command, flags: {}, words: [] };
  if (command === 'start') {
    const index = options.indexOf('--display');
    if (index >= 0 && /^-\d+$/.test(options[index + 1]))
      args.splice(index, 2, '--display=' + options[index + 1]);
  }
  const parsed = parseArgs({
    args,
    allowPositionals: true,
    tokens: true,
    options: Object.fromEntries(
      commands[command].map((name) => [
        name,
        { type: ['all', 'wait', 'append'].includes(name) ? 'boolean' : 'string' },
      ]),
    ),
  });
  const { values: flags, positionals: words, tokens } = parsed;
  const seen = new Set();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (seen.has(token.name)) throw new Error(`重复参数 --${token.name}`);
    seen.add(token.name);
    if (typeof token.value === 'string' && !token.value.trim())
      throw new Error(`--${token.name} 不能为空`);
  }
  if ((command === 'say' || command === 'show') && !words.join(' ').trim())
    throw new Error(`${command} 内容不能为空`);
  if (command !== 'say' && words.length > (['show', 'skill'].includes(command) ? 1 : 0))
    throw new Error(`${command} 命令有多余参数`);
  if (command === 'attach' && !flags.session) throw new Error('attach 需要 --session ID');
  if (
    command === 'start' &&
    flags.display !== undefined &&
    (!/^-?\d+$/.test(flags.display) || !Number.isSafeInteger(Number(flags.display)))
  )
    throw new Error('屏幕 ID 必须是整数，负数请用 --display=-1');
  if (flags.timeout !== undefined) {
    if (command !== 'wait' && !flags.wait) throw new Error('--timeout 需要 --wait');
    if (!/^\d+$/.test(flags.timeout) || Number(flags.timeout) < 1 || Number(flags.timeout) > 480)
      throw new Error('timeout 必须是 1–480 的整数秒');
  }
  if (
    command === 'zoom' &&
    (!/^\d+,\d+,\d+,\d+$/.test(flags.rect) ||
      flags.rect
        .split(',')
        .some((s, i) => !Number.isSafeInteger(Number(s)) || (i >= 2 && Number(s) === 0)))
  )
    throw new Error('zoom 需要 --rect x,y,w,h，宽高为正整数');
  if (flags.agent && flags['skills-dir']) throw new Error('请只选择 --agent 或 --skills-dir');
  return { command, flags, words };
}
