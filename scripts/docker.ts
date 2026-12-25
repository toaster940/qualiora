import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import {
  containerArgs,
  dockerEnv,
  dockerStatus,
  image,
  suites,
  type Suite,
} from '../src/console/docker.js';

const action = process.argv[2] ?? 'status';
let stopped = false;
let active: string | undefined;
function docker(args: string[]) {
  return new Promise<number>((done, reject) => {
    const child = spawn('docker', args, { env: dockerEnv(), stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('close', (code) => done(code ?? 1));
  });
}
function stop() {
  if (stopped) return;
  stopped = true;
  if (active) void docker(['stop', '--time', '3', active]).catch(() => {});
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
async function main() {
  if (
    process.argv.length > 3 ||
    (!['status', 'booking', 'build'].includes(action) && !Object.hasOwn(suites, action))
  )
    throw Error('Use docker status, build, api, smoke, ui, regression, bdd or booking.');
  const status = await dockerStatus();
  console.log(
    'Docker Engine',
    status.engine ?? 'unavailable',
    '· Compose',
    status.compose ?? 'unavailable',
    '·',
    image,
    status.built ? 'cached' : 'not built',
  );
  if (!status.engine)
    throw Error('Start Docker Desktop or Docker Engine and confirm docker info works.');
  if (action === 'status') return 0;
  if (stopped) return 130;
  if (action === 'booking') {
    if (!status.compose) throw Error('Install Docker Compose for booking services.');
    return new Promise<number>((done, reject) => {
      const child = spawn('sh', ['qa/run.sh'], { stdio: 'inherit', env: dockerEnv() });
      child.once('error', reject);
      child.once('close', (code) => done(code ?? 1));
    });
  }
  console.log('Building', image, 'from the current project');
  const build = await docker(['build', '--tag', image, '.']);
  if (build || action === 'build' || stopped) return build;
  const name = 'qualiora-' + action + '-' + Date.now() + '-' + randomUUID().slice(0, 8);
  const out = resolve('artifacts', name);
  mkdirSync('artifacts', { recursive: true });
  mkdirSync(out);
  const events = process.env.QUALITY_EVENTS;
  if (events) {
    if (dirname(events) !== resolve('artifacts/dashboard') || !events.endsWith('.ndjson'))
      throw Error('Expected an Orbit event file.');
    writeFileSync(events, '', { flag: 'wx', mode: 0o600 });
  }
  console.log('Container', name, '· reports', out);
  active = name;
  return docker(containerArgs(action as Suite, name, out, events));
}
try {
  const code = await main();
  process.exitCode = stopped ? 130 : code;
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Docker command failed');
  process.exitCode = 1;
}
