import { latest } from '../agent/store.js';
import { skill, skillIds, knowledge } from '../agent/skills.js';
import { generationSettings } from '../../lab/generation.js';
import 'dotenv/config';
import express, { type Response } from 'express';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, unlinkSync, realpathSync } from 'node:fs';
import { resolve, dirname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { dockerStatus } from './docker.js';
import { actions } from './catalog.js';
import { add, clean, dir, labFiles, recent, reportPaths, save, type Run } from './runs.js';
import { promote } from '../../lab/review.js';
const host = '127.0.0.1';
const port = Number(process.env.DASHBOARD_PORT || 4180);
if (!Number.isInteger(port) || port < 1024 || port > 65534 || !process.env.npm_execpath)
  throw Error('Use npm run dashboard with a valid DASHBOARD_PORT');
const base = 'http://' + host + ':' + port;
const reportBase = 'http://' + host + ':' + (port + 1);
const app = express(),
  reports = express();
const token = randomUUID();
for (const [server, url] of [
  [app, base],
  [reports, reportBase],
] as const) {
  server.disable('x-powered-by');
  server.use((req, res, next) => {
    if (req.headers.host !== url.slice(7)) return res.sendStatus(403);
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    if (server === app) {
      if (req.headers.origin && req.headers.origin !== base) return res.sendStatus(403);
      if (
        req.method !== 'GET' &&
        (req.headers.origin !== base ||
          req.get('x-dashboard') !== token ||
          !req.is('application/json'))
      )
        return res.sendStatus(403);
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
    }
    next();
  });
}
let branch = 'Local workspace';
try {
  branch =
    execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim() ||
    'Detached HEAD';
} catch {
  /* No git metadata */
}
let links = reportPaths();
const history = recent();
let current: Run | undefined = history[0];
if (current?.id.startsWith('import-') && !current.reports.length)
  current.reports = ['Playwright', 'Results JSON'];
let job: ChildProcess | undefined;
let file = '',
  offset = 0,
  dirty = false;
const clients = new Set<Response>();
function state() {
  return {
    run: current,
    history: history.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      started: r.started,
      ended: r.ended,
      count: r.tests.length,
      failed: r.tests.filter((t) => t.status === 'failed').length,
    })),
    reports: links.map(({ name, path, updated, size }) => ({
      name,
      updated,
      size,
      url: reportBase + '/' + path,
    })),
    repair: latest('heal'),
    uiDraft: latest('explore'),
    drafts: labFiles('draft'),
  };
}
function push() {
  dirty = false;
  if (!clients.size) return;
  const data = 'data: ' + JSON.stringify(state()) + '\n\n';
  for (const client of clients) if (!client.writableNeedDrain) client.write(data);
}
function consume(run: Run, line: string) {
  try {
    const event = JSON.parse(line);
    if (
      event.stage &&
      run.action === 'workflow:pipeline' &&
      ['running', 'failed', 'passed', 'skipped'].includes(event.stage.status)
    ) {
      run.stages ??= [];
      const index = run.stages.findIndex((s) => s.id === event.stage.id);
      if (index === -1) run.stages.push(event.stage);
      else run.stages[index] = event.stage;
    } else if (Number.isInteger(event.total)) run.total += event.total;
    else if (
      typeof event.id === 'string' &&
      typeof event.name === 'string' &&
      ['running', 'passed', 'failed', 'skipped'].includes(event.status)
    )
      add(run, event);
    dirty = true;
  } catch {
    console.warn('Invalid test event');
  }
}
function drain() {
  if (!current || !file || !existsSync(file)) return;
  const data = readFileSync(file, 'utf8');
  const end = data.lastIndexOf('\n') + 1;
  if (end <= offset) return;
  for (const line of data.slice(offset, end).trim().split('\n')) consume(current, line);
  offset = end;
}
setInterval(() => {
  drain();
  if (dirty) push();
}, 180).unref();
function log(run: Run, raw: string) {
  const text = clean(raw).trimEnd();
  const marker = text.indexOf('::quality::');
  if (marker !== -1 && run.action === 'qa:docker' && /^tests-\d+\s+\| ::quality::/.test(text)) {
    consume(run, text.slice(marker + '::quality::'.length));
    return;
  }
  if (!text.trim() || /NO_COLOR|trace-warnings|^\.{3,}$/.test(text)) return;
  const spec = text.match(/^([✔✖﹣]) (.+?) \(([\d.]+)ms\)$/);
  if (spec)
    add(run, {
      id: 'node-' + run.lines.length + '-' + spec[2],
      name: spec[2]!,
      status: spec[1] === '✔' ? 'passed' : spec[1] === '✖' ? 'failed' : 'skipped',
      project: 'Node',
      duration: Number(spec[3]),
      at: Date.now(),
    });
  run.lines.push(text);
  if (run.lines.length > 650) run.lines.shift();
  dirty = true;
}
function kill(child: ChildProcess, signal: NodeJS.Signals) {
  if (!child.pid || job !== child) return;
  try {
    if (process.platform === 'win32')
      spawn('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    else process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}
function stop() {
  if (!job || !current || current.status === 'stopping') return;
  const child = job;
  current.status = 'stopping';
  log(current, 'Stopping run…');
  kill(child, 'SIGINT');
  setTimeout(() => kill(child, 'SIGKILL'), 15000).unref();
}
app.use(express.json({ limit: '3mb' }));
app.get('/api/config', (_, res) =>
  res.json({
    actions,
    remoteSpec: !!process.env.ORBIT_SPEC_URL,
    skills: skillIds.map(skill),
    knowledge,
    branch,
    token,
    live: generationSettings().hasKey,
    generation: generationSettings(),
    generationModels: {
      openai: generationSettings({ ...process.env, SCENARIO_PROVIDER: 'openai' }).model,
      codex: generationSettings({ ...process.env, SCENARIO_PROVIDER: 'codex' }).model,
    },
    model: process.env.OPENAI_MODEL || 'gpt-6.1-sol',
  }),
);
app.get('/api/docker', async (_req, res) => res.json(await dockerStatus()));
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  clients.add(res);
  res.write('data: ' + JSON.stringify(state()) + '\n\n');
  const pulse = setInterval(() => res.write(': keepalive\n\n'), 15000);
  req.on('close', () => {
    clients.delete(res);
    clearInterval(pulse);
  });
});
app.get('/api/insights/:id', (req, res) => {
  const id = skillIds.find((s) => s === req.params.id);
  if (!id) return res.sendStatus(404);
  return res.json(latest(id) ?? null);
});
app.get('/api/run/:id', (req, res) => {
  const run = history.find((r) => r.id === req.params.id);
  if (!run) return res.sendStatus(404);
  res.json(run);
});
app.post('/api/stop', (req, res) => {
  if (!job || current?.id !== req.body?.id) return res.sendStatus(409);
  stop();
  res.sendStatus(202);
});
app.post('/api/start', (req, res) => {
  if (job) return res.status(409).send('A run is already active.');
  const action = actions.find((a) => a.id === req.body?.action);
  if (!action) return res.status(400).send('Unknown action.');
  const id = String(Date.now());
  const args = [...action.args];
  const env = {
    ...process.env,
    PLAYWRIGHT_HTML_OPEN: 'never',
    ORBIT_AUTO_AI: req.body.input?.ai === true ? '1' : '0',
    QUALITY_EVENTS: resolve(dir, id + '.ndjson'),
    NO_COLOR: '1',
  };
  let inputFile: string | undefined;
  if (action.id.startsWith('workflow:')) {
    inputFile = resolve(dir, id + '.input.data');
    writeFileSync(inputFile, JSON.stringify(req.body.input ?? {}), { flag: 'wx', mode: 0o600 });
    args.push(inputFile);
  }
  if (req.body.provider !== undefined) {
    if (
      !['agent:scenarios', 'eval:benchmark'].includes(action.id) ||
      !['codex', 'openai'].includes(req.body.provider)
    )
      return res.status(400).send('Unsupported generation provider.');
    Object.assign(env, { SCENARIO_PROVIDER: req.body.provider });
  }
  if (action.id === 'agent') {
    const goal = req.body.goal;
    if (
      !process.env.OPENAI_API_KEY ||
      typeof goal !== 'string' ||
      !goal.trim() ||
      goal.length > 8000 ||
      goal.startsWith('-') ||
      goal.includes('\0')
    )
      return res.status(400).send('Enter an investigation goal and configure OPENAI_API_KEY.');
    args.push(goal);
  }
  if (action.id === 'agent:review' && req.body.draft) {
    if (!labFiles('draft').includes(req.body.draft))
      return res.status(400).send('Select an existing draft.');
    args.push('artifacts/lab/' + req.body.draft);
  }
  if (['agent:execute', 'agent:generate'].includes(action.id)) {
    try {
      const data = promote(req.body.record);
      const path = resolve(dir, id + '.approved.data');
      writeFileSync(path, JSON.stringify(data), { flag: 'wx' });
      args.push(path);
    } catch {
      return res
        .status(400)
        .send(
          'Use a reviewed JSON download with the current contract, four categories and required assertions.',
        );
    }
  }
  if (action.id === 'probes') Object.assign(env, { LAB_PROBES: '1' });
  const run: Run = {
    id,
    action: action.id,
    title: action.title,
    started: Date.now(),
    status: 'running',
    total: 0,
    tests: [],
    lines: [],
    reports: [],
  };
  current = run;
  file = env.QUALITY_EVENTS;
  offset = 0;
  const command = [
    process.env.npm_execpath!,
    ...(action.id === 'sbom' ? ['--silent'] : []),
    'run',
    action.script,
    ...(args.length ? ['--', ...args] : []),
  ];
  log(run, '$ npm run ' + action.script + ' ' + action.args.join(' '));
  const child = spawn(process.execPath, command, {
    env,
    shell: false,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  job = child;
  let inventory = '';
  for (const stream of [child.stdout, child.stderr]) {
    let pending = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      if (stream === child.stdout && action.id === 'sbom') {
        inventory += chunk;
        return;
      }
      const rows = (pending + chunk).split(/[\n\r]/);
      pending = rows.pop()!.slice(-8000);
      rows.forEach((line) => log(run, line));
    });
    stream.on('end', () => {
      if (pending) log(run, pending);
    });
  }
  child.once('error', (e) => log(run, e.message));
  child.once('close', (code) => {
    drain();
    if (inputFile && existsSync(inputFile)) unlinkSync(inputFile);
    if (existsSync(file)) unlinkSync(file);
    file = '';
    if (inventory && code === 0) {
      writeFileSync('artifacts/sbom.json', inventory);
      log(run, 'Saved artifacts/sbom.json');
    }
    for (const stage of run.stages ?? []) if (stage.status === 'running') stage.status = 'failed';
    run.exit = code;
    run.ended = Date.now();
    const stopping = run.status === 'stopping';
    for (const test of run.tests) if (test.status === 'running') test.status = 'interrupted';
    run.status = stopping
      ? 'cancelled'
      : code === 0 && !run.tests.some((t) => ['failed', 'interrupted'].includes(t.status))
        ? 'passed'
        : 'failed';
    log(run, 'Process ' + (stopping ? 'cancelled' : 'exited with code ' + code));
    links = reportPaths();
    run.reports = links.filter((l) => l.updated >= run.started).map((l) => l.name);
    save(run);
    history.unshift(run);
    history.splice(30);
    job = undefined;
    push();
  });
  push();
  res.status(202).json({ id });
});
app.get('/icons.js', (_, res) =>
  res.sendFile(resolve('node_modules/lucide/dist/umd/lucide.min.js')),
);
app.get('/inter.woff2', (_, res) =>
  res.sendFile(
    resolve('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'),
  ),
);
app.use(express.static(resolve('src/console/public')));
reports.get(/.*/, (req, res) => {
  const path = resolve('.' + req.path);
  if (
    !links.some(
      (l) =>
        resolve(l.path) === path ||
        (l.path.endsWith('/index.html') && path.startsWith(resolve(dirname(l.path)) + sep)),
    )
  )
    return res.sendStatus(404);
  if (!existsSync(path) || realpathSync(path) !== path) return res.sendStatus(404);
  res.sendFile(path);
});
reports.listen(port + 1, host, () =>
  app.listen(port, host, () => console.log('Qualiora · Orbit ' + base)),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    if (job) {
      job.once('close', () => process.exit());
      stop();
    } else process.exit();
  });
