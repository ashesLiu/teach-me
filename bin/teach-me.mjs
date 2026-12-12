#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { profileDirectory } from '../src/host/profile.ts';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { parseCommand } from './arguments.mjs';
import { postJson } from './http.mjs';
import { installSkill, skillDestination, skillStatus } from './skill.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = profileDirectory();
// The Windows distribution runs the bundled CLI with Electron's Node runtime.
const installed = import.meta.tmaInstalled === true;
const repair = installed ? 'Reinstall Teach me, Agent' : 'npm run build';
const launchAdvice = installed
  ? '请从开始菜单打开应用并检查配置目录的 runtime.log'
  : '请用 npm start 查看诊断';
let parsed;
try {
  parsed = parseCommand(process.argv.slice(2));
} catch (e) {
  console.error(`tma: ${e.message}`);
  process.exit(1);
}
const { command, flags, words } = parsed;
const endpointFile = path.join(home, 'endpoint.json');
const client = String(
  flags.client || process.env.TEACH_ME_CLIENT || process.env.CODEX_THREAD_ID || 'default',
);
const driverFile = path.join(
  home,
  'clients',
  createHash('sha256').update(client).digest('hex') + '.json',
);
async function saveDriver() {
  await fs.mkdir(path.dirname(driverFile), { recursive: true });
  await fs.writeFile(driverFile, JSON.stringify(driver), { mode: 0o600 });
}
const read = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let endpoint = await read(endpointFile);
let driver = await read(driverFile);
async function call(route, data = {}, timeout = 30000) {
  if (!endpoint) throw new Error('应用未启动。先运行 start。');
  return postJson(
    endpoint.port,
    route,
    {
      'x-companion-token': endpoint.token,
      ...(driver ? { 'x-session-token': driver.token } : {}),
    },
    data,
    timeout,
  );
}
async function alive() {
  try {
    await call('status', {}, 1500);
    return true;
  } catch {
    return false;
  }
}
const out = (value) =>
  console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
async function printThenAck(result) {
  // Print before ack: a process killed before this output will redeliver.
  await new Promise((resolve, reject) =>
    process.stdout.write(JSON.stringify(result, null, 2) + '\n', (err) =>
      err ? reject(err) : resolve(),
    ),
  );
  if (result.messages?.length)
    await call('ack', { id: Math.max(...result.messages.map((m) => m.id)) });
}
async function deliverThenWait(delivered, seconds) {
  const result = await call('wait', { timeoutMs: seconds * 1000 }, seconds * 1000 + 10000);
  await printThenAck({ delivered, ...result });
}
try {
  if (command === 'version')
    out(JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version);
  else if (command === 'doctor') {
    const exists = (file) =>
      fs.access(path.join(root, file)).then(
        () => true,
        () => false,
      );
    const built = (
      await Promise.all(
        ['dist/host/main.cjs', 'dist/host/preload.cjs', 'dist/ui/index.html'].map(exists),
      )
    ).every(Boolean);
    const running = await alive();
    const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
    const status = running ? await call('status', {}, 1500) : null;
    const connected = status?.connected === true;
    out({
      version,
      node: process.versions.node,
      platform: process.platform,
      built,
      running,
      connected,
      desktopCapture: status?.desktopCapture ?? process.platform === 'win32',
      appVersion: status?.version ?? null,
      next: !built
        ? repair
        : !running
          ? 'tma start'
          : status.version !== version
            ? 'Restart the App to use this CLI version'
            : connected
              ? 'tma wait'
              : status.session && status.session.phase !== 'ended'
                ? 'tma attach --session ' + status.session.id
                : 'tma start',
    });
    if (
      !built ||
      Number.parseInt(process.versions.node) < 24 ||
      (running && version !== status.version)
    )
      process.exitCode = 1;
  } else if (command === 'protocol')
    out(await fs.readFile(path.join(root, 'docs/AGENT-PROTOCOL.md'), 'utf8'));
  else if (command === 'skill' || command === 'install-skill') {
    const verb = command === 'install-skill' ? 'install' : words[0] || 'status';
    if (flags.agent && flags.agent !== 'codex')
      throw new Error('当前内置安装目标为 codex；其他兼容宿主请使用 --skills-dir 明确指定目录。');
    const options = {
      source: path.join(root, 'skills/teach-me/SKILL.md'),
      destination: skillDestination({ skillsDir: flags['skills-dir'] }),
    };
    if (verb === 'path') out(options.destination);
    else if (verb === 'status') out(await skillStatus(options));
    else if (verb === 'install') {
      const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
      out({
        ...(await installSkill({ ...options, version })),
        next: "Reload your Agent skills or open a new session, then invoke the teach-me skill using your host's loading rules.",
      });
    } else
      throw new Error('用法：tma skill install|status|path [--agent codex] [--skills-dir 目录]');
  } else if (command === 'help') {
    out(
      `Teach me, Agent - guide without taking control.

Usage: tma <command> [options]
Aliases: ${installed ? 'tma.cmd / teach-me-agent.cmd' : 'teach-me-agent / node bin/teach-me.mjs'}

Commands:
  doctor                              Check build, platform and connection
  start [--topic TOPIC] [--display ID]  Start the App and a teaching session
  attach --session ID                 Request access to an existing session
  wait [--timeout SECONDS]             Wait for user messages (default: 480)
  say TEXT [--append] [--wait]         Send a short message; --append extends
                                       the last one
  show JSON_OR_FILE|- [--wait]           Show annotations; requires a nonempty say
  capture                             Take a screenshot with user approval
  zoom --shot ID --rect x,y,w,h        Crop the same screenshot frame
  clear [--all]                       Clear Agent annotations; all also clears user drawings
  board / status                      Inspect the board or session status
  stop                                Close the App
  skill install                       Install or update the teaching skill
  skill status / path                 Inspect skill status or destination
  protocol                            Print the full Agent protocol
  --help, -h                          Show this help
  --version, -v                       Print the version

Use --client NAME on session commands to identify each Agent.
Append --wait [--timeout SECONDS] to say or show to deliver and resume
waiting in a single command; the combined output is
{delivered, messages, ended, timeout} and the CLI still acknowledges
after printing. Never run it alongside a separate wait.
Use --skills-dir DIR to install into your Agent's skills directory.
The optional --agent codex flag selects the built-in location preset.
Default skill directory: CODEX_HOME/skills or ~/.codex/skills.

Keyboard scene (no screenshot): {"say":"Save","pattern":"keys","keys":["Ctrl","S"]}
Visual scene: {"say":"Open","shot":"s1","pattern":"point","to":[100,100]}
Use pixels from the inspected shot. Check desktopCapture with doctor first.`,
    );
  } else if (command === 'start') {
    let secret = '';
    if (flags.topic?.length > 500) throw new Error('教学主题最多 500 字');
    if (!(await alive())) {
      await fs.mkdir(home, { recursive: true });
      await fs.access(path.join(root, 'dist/host/main.cjs')).catch(() => {
        throw new Error(repair);
      });
      secret = randomUUID();
      const env = { ...process.env, TEACH_ME_AGENT_HOME: home, TMA_LAUNCH_SECRET: secret };
      delete env.ELECTRON_RUN_AS_NODE;
      // A packaged executable loads resources/app itself. The source launcher resolves Electron.
      const args = installed ? [] : [path.join(root, 'scripts/launch.mjs')];
      const child = spawn(process.execPath, args, {
        cwd: installed ? path.dirname(process.execPath) : root,
        detached: true,
        windowsHide: !installed,
        stdio: 'ignore',
        env,
      });
      let launchError;
      child.on('error', (e) => {
        launchError = e;
      });
      child.on('exit', (code) => {
        if (code !== 0) launchError = new Error(`Electron 启动失败（${code}），${launchAdvice}`);
      });
      child.unref();
      for (let n = 0; n < 600; n++) {
        await pause(150);
        if (launchError) throw launchError;
        endpoint = await read(endpointFile);
        if (await alive()) break;
      }
      if (!(await alive())) throw new Error(`Electron 未能启动，${launchAdvice}`);
    }
    driver = await call(
      'start',
      {
        topic: flags.topic || '',
        launchSecret: secret,
        displayId: flags.display ? Number(flags.display) : undefined,
      },
      65000,
    );
    await saveDriver();
    out({ id: driver.id });
  } else if (command === 'attach') {
    driver = await call('attach', { session: flags.session }, 65000);
    await saveDriver();
    out({ id: driver.id });
  } else if (command === 'wait') {
    const seconds = Number(flags.timeout ?? 480);
    await printThenAck(await call('wait', { timeoutMs: seconds * 1000 }, seconds * 1000 + 10000));
  } else if (command === 'say') {
    if (words.join(' ').length > 8000) throw new Error('单次消息最多 8000 字');
    const seconds = flags.wait ? Number(flags.timeout ?? 480) : 0;
    const payload = { text: words.join(' ') };
    if (flags.append) payload.append = true;
    const delivered = await call('say', payload);
    if (seconds) await deliverThenWait(delivered, seconds);
    else out(delivered);
  } else if (command === 'show') {
    const seconds = flags.wait ? Number(flags.timeout ?? 480) : 0;
    let text = words.join(' ');
    if (text === '-') {
      const chunks = [];
      let length = 0;
      for await (const chunk of process.stdin) {
        length += chunk.length;
        if (length > 512 * 1024) throw new Error('场景超过 512KB');
        chunks.push(chunk);
      }
      text = Buffer.concat(chunks).toString('utf8');
    } else if (!text.trim().startsWith('{')) {
      if ((await fs.stat(text)).size > 512 * 1024) throw new Error('场景超过 512KB');
      text = await fs.readFile(text, 'utf8');
    }
    if (Buffer.byteLength(text) > 512 * 1024) throw new Error('场景超过 512KB');
    let scene;
    try {
      scene = JSON.parse(text.trim());
    } catch {
      throw new Error('场景需要有效的 UTF-8 JSON，请检查文件或标准输入');
    }
    const delivered = await call('show', scene);
    if (seconds) await deliverThenWait(delivered, seconds);
    else out(delivered);
  } else if (command === 'zoom') {
    out(await call('zoom', { shot: flags.shot, rect: flags.rect.split(',').map(Number) }));
  } else if (command === 'clear') out(await call('clear', { all: !!flags.all }));
  else if (['status', 'board', 'capture', 'stop'].includes(command))
    out(await call(command, {}, command === 'capture' ? 100000 : 30000));
  else throw new Error(`未知命令：${command}`);
} catch (e) {
  console.error(`tma: ${e.message}`);
  process.exitCode = 1;
}
