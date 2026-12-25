import { execFile } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { homedir } from 'node:os';
import { promisify } from 'node:util';

export const image = 'qualiora:local';
export const suites = {
  api: ['test:api'],
  smoke: ['test:smoke'],
  ui: ['test:ui', '--', '--grep-invert', '@visual'],
  regression: ['test', '--', '--grep-invert', '@visual'],
  bdd: ['test:bdd'],
};
export type Suite = keyof typeof suites;
export const dockerEnv = () => ({
  ...process.env,
  PATH: [
    process.env.PATH,
    join(homedir(), '.docker', 'bin'),
    '/Applications/Docker.app/Contents/Resources/bin',
  ].join(delimiter),
});
const inspect = async (args: string[]) => {
  try {
    const { stdout } = await promisify(execFile)('docker', args, {
      env: dockerEnv(),
      timeout: 6000,
      windowsHide: true,
    });
    return stdout.trim();
  } catch {
    return null;
  }
};
export async function dockerStatus() {
  const [engine, compose, built] = await Promise.all([
    inspect(['version', '--format', '{{.Server.Version}}']),
    inspect(['compose', 'version', '--short']),
    inspect(['image', 'inspect', image, '--format', '{{.Id}}']),
  ]);
  return { engine, compose, image, built: Boolean(built) };
}
export function containerArgs(suite: Suite, name: string, out: string, events?: string) {
  if (!Object.hasOwn(suites, suite)) throw Error('Unknown Docker suite');
  return [
    'run',
    '--rm',
    '--init',
    '--name',
    name,
    '--shm-size=1g',
    '--network',
    'none',
    '--volume',
    out + ':/work/artifacts',
    '--env',
    'PLAYWRIGHT_HTML_OUTPUT_DIR=/work/artifacts/report',
    ...(events
      ? [
          '--volume',
          events + ':/work/qualiora.ndjson',
          '--env',
          'QUALITY_EVENTS=/work/qualiora.ndjson',
        ]
      : []),
    image,
    'npm',
    'run',
    ...suites[suite],
  ];
}
