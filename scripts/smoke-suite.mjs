import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const suites = [
  ['test-desktop'],
  ['layout-smoke'],
  ['delivery-smoke'],
  ['mini-panel'],
  ['dogfood', '--verify'],
  ['shutdown-smoke'],
];
if (process.platform === 'win32') suites.push(['smoke']);
else console.log('Windows native helper and capture fixtures require a Windows desktop.');

for (const [name, ...args] of suites) {
  console.log('▶', name, ...args);
  try {
    const { stdout } = await run(process.execPath, [`scripts/${name}.mjs`, ...args], {
      timeout: 180000 + Number(process.env.TMA_LONG_WAIT_MS || 0),
      windowsHide: true,
    });
    // Fault-injection tests also emit expected errors on stderr.
    console.log(stdout.trim());
  } catch (error) {
    console.error(error.stdout, error.stderr);
    throw error;
  }
}
