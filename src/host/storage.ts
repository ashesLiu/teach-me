import { defaults, settingsSchema, type Settings } from '../shared/protocol.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
export async function pruneSessions(home: string, days: number) {
  if (days <= 0) return;
  const root = path.resolve(home, 'sessions');
  await fs.mkdir(root, { recursive: true });
  const realRoot = await fs.realpath(root);
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !/^[0-9a-f-]{36}$/i.test(entry.name))
      continue;
    const target = path.resolve(root, entry.name);
    if (path.dirname(target) !== root) continue;
    const realTarget = await fs.realpath(target);
    if (path.dirname(realTarget).toLowerCase() !== realRoot.toLowerCase()) continue;
    const stat = await fs.stat(realTarget);
    if (stat.mtimeMs < Date.now() - days * 86400000)
      await fs.rm(realTarget, { recursive: true, force: true });
  }
}

function persistentSettings(value: Settings): Settings {
  return value.captureTier === 'lesson' ? { ...value, captureTier: 'ask' } : value;
}
export async function readSettings(home: string): Promise<Settings> {
  try {
    const saved = JSON.parse(await fs.readFile(path.join(home, 'settings.json'), 'utf8'));
    const result = settingsSchema.safeParse(saved);
    return result.success ? persistentSettings(result.data) : structuredClone(defaults);
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT')
      return structuredClone(defaults);
    throw error;
  }
}
export async function saveSettings(home: string, next: Settings) {
  const portable = persistentSettings(next);
  const target = path.join(home, 'settings.json');
  const tmp = target + '.tmp';
  try {
    await fs.writeFile(tmp, JSON.stringify(portable, null, 2), { mode: 0o600 });
    await fs.rename(tmp, target);
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}
