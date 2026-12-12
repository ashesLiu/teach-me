import os from 'node:os';
import path from 'node:path';

export function profileDirectory(
  env = process.env,
  platform: NodeJS.Platform = process.platform,
  user = os.homedir(),
) {
  if (env.TEACH_ME_AGENT_HOME) return path.resolve(env.TEACH_ME_AGENT_HOME);
  const base =
    platform === 'win32'
      ? env.APPDATA || path.join(user, 'AppData', 'Roaming')
      : platform === 'darwin'
        ? path.join(user, 'Library', 'Application Support')
        : env.XDG_CONFIG_HOME || path.join(user, '.config');
  return path.resolve(base, 'teach-me-agent-v2');
}
