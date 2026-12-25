import { agentView } from './agents.js';
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const icon = (name, cls = '') => '<i class="' + cls + '" data-lucide="' + name + '"></i>';
function icons() {
  lucide.createIcons();
  document
    .querySelectorAll('svg[data-lucide]')
    .forEach((node) => node.removeAttribute('data-lucide'));
}
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour12: false });
const date = (t) =>
  new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + time(t);
const duration = (d) =>
  d < 1000
    ? Math.round(d) + 'ms'
    : d < 60000
      ? (d / 1000).toFixed(1) + 's'
      : Math.floor(d / 60000) + 'm ' + Math.floor((d % 60000) / 1000) + 's';
const badge = (s) => '<span class="status ' + s + '">' + cap(s) + '</span>';
const link = (r) =>
  '<a class="btn" href="' +
  esc(r.url) +
  '" target="_blank" rel="noopener">' +
  icon('external-link') +
  'View report</a>';
const config = await fetch('/api/config').then((r) => r.json());
$('branch').textContent = config.branch;
let state = {},
  selected,
  run,
  view,
  rows = [],
  follow = true,
  online = false,
  busy = false;
let toast,
  rawMode = false;
function notice(msg) {
  $('notice').hidden = false;
  $('notice').textContent = msg;
  clearTimeout(toast);
  toast = setTimeout(() => ($('notice').hidden = true), 4200);
}
function modal(title, html) {
  $('dt').textContent = title;
  $('body').innerHTML = html;
  icons();
  $('dialog').showModal();
}
$('close').onclick = () => $('dialog').close();
$('dialog').onclick = (e) => {
  if (e.target === $('dialog') && e.offsetX < 0) $('dialog').close();
};
$('settings').onclick = () =>
  modal(
    'Local runner',
    '<p>Connected to ' +
      esc(location.origin) +
      '<br>Project · Qualiora<br>Branch · ' +
      esc(config.branch) +
      '<br>OpenAI · ' +
      (config.live ? esc(config.model) : 'No API key configured') +
      '</p><pre>npx qualiora orbit</pre><p>One job runs at a time. Closing this page leaves the runner active. The last 30 runs are available in Run history.</p>',
  );
function route() {
  view = location.hash.slice(1);
  if (!['overview', 'agents', 'reports', 'history'].includes(view)) view = 'overview';
  for (const a of document.querySelectorAll('nav a')) {
    const on = a.hash === '#' + view;
    a.classList.toggle('active', on);
    $(a.hash.slice(1)).hidden = !on;
    if (on) $('pageTitle').textContent = on && view === 'overview' ? 'Run overview' : a.textContent;
  }
  if (view !== 'overview') selected = null;
  render();
  window.scrollTo(0, 0);
}
window.onhashchange = route;
const source = new EventSource('/api/events');
function connected(ok) {
  online = ok;
  $('connection').classList.toggle('online', ok);
  $('connection').innerHTML = '<b class="dot"></b>' + (ok ? 'Local runner' : 'Reconnecting');
}
source.onopen = () => connected(true);
source.onerror = () => {
  connected(false);
  render();
};
source.onmessage = (e) => {
  state = JSON.parse(e.data);
  busy = ['running', 'stopping'].includes(state.run?.status);
  if (selected?.id === state.run?.id) selected = null;
  render();
};
async function post(path, data) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-dashboard': config.token },
    body: JSON.stringify(data),
  });
  if (!response.ok)
    throw Error(
      response.status === 403 ? 'Runner restarted. Refresh the page.' : await response.text(),
    );
}
function render() {
  run = selected || state.run;
  $('docker').disabled = $('launch').disabled = $('agent').disabled = busy || !online;
  const reports = state.reports || [];
  if (view === 'agents') {
    if (!config.skills) {
      $('agents').innerHTML =
        '<article class="card skill"><h2>Restart Orbit to load the agents</h2><p>This runner started before the agents were installed. Stop it in its terminal and run npm run dashboard again. Other test actions are still available.</p></article>';
      return;
    }
    agentView({
      root: $('agents'),
      config,
      state,
      disabled: busy || !online,
      launch,
      esc,
      icon,
      modal,
      notice,
    });
    icons();
    return;
  }
  if (view === 'reports') {
    $('reports').innerHTML =
      reports
        .map(
          (r) =>
            '<a class="card report" target="_blank" rel="noopener" href="' +
            esc(r.url) +
            '">' +
            icon(r.url.endsWith('.json') ? 'file-json' : 'chart-column') +
            '<div><h3>' +
            esc(r.name) +
            '</h3><p>' +
            date(r.updated) +
            ' · ' +
            Math.ceil(r.size / 1024) +
            ' KB</p></div>' +
            icon('arrow-up-right') +
            '</a>',
        )
        .join('') || '<p class="empty">Run a suite to create a report.</p>';
    icons();
    return;
  }
  if (view === 'history') {
    const list = busy
      ? [{ ...state.run, count: state.run.tests.length }, ...state.history]
      : state.history || [];
    $('history').innerHTML =
      '<div class="card"><table><thead><tr><th>Run</th><th>Started</th><th>Status</th><th>Tests</th><th>Duration</th></tr></thead><tbody>' +
      list
        .map(
          (r) =>
            '<tr tabindex="0" data-history="' +
            r.id +
            '"><td>' +
            esc(r.title) +
            '</td><td>' +
            date(r.started) +
            '</td><td>' +
            badge(r.status) +
            '</td><td>' +
            r.count +
            '</td><td>' +
            duration((r.ended || Date.now()) - r.started) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>';
    if (!list.length) $('history').innerHTML = '<p class="empty">No runs yet.</p>';
    return;
  }
  const active = run && !run.ended;
  $('stages').hidden = !run?.stages?.length;
  $('stages').innerHTML = (run?.stages ?? [])
    .map(
      (s) =>
        '<div class="stage ' +
        esc(s.status) +
        '">' +
        icon(
          s.status === 'running'
            ? 'loader-circle'
            : s.status === 'passed'
              ? 'circle-check'
              : s.status === 'skipped'
                ? 'circle-minus'
                : 'circle-x',
        ) +
        '<div><strong>' +
        esc(s.title) +
        '</strong><small>' +
        esc(s.detail || s.status) +
        '</small></div></div>',
    )
    .join('');
  const tests = run?.tests || [];
  const total = Math.max(run?.total || 0, tests.length);
  const count = (status) => tests.filter((t) => t.status === status).length;
  const passed = count('passed'),
    failed = count('failed'),
    skipped = count('skipped'),
    running = count('running');
  const done = passed + failed + skipped;
  const progress = active && run.total ? done / total : passed / (passed + failed);
  $('progress').textContent = Number.isFinite(progress) ? +(100 * progress).toFixed(1) + '%' : '—';
  $('arc').style.strokeDasharray = (progress || 0) * 100 + ' 100';
  $('arc').style.opacity = progress ? 1 : 0;
  $('ringText').textContent = active && run.total ? 'Complete' : 'Pass rate';
  $('numbers').innerHTML = [
    ['layers', 'running', active && !run.total ? 'Seen' : 'Total tests', total],
    ['circle-check', 'passed', 'Passed', passed],
    ['circle-x', 'failed', 'Failed', failed],
    ['circle-minus', 'skipped', 'Skipped', skipped],
  ]
    .map(
      ([i, c, k, n]) =>
        '<div class="metric"><div>' + icon(i, c) + k + '</div><strong>' + n + '</strong></div>',
    )
    .join('');
  $('suite').textContent = run?.title || 'Ready to run';
  $('badge').innerHTML = run ? badge(run.status) : '';
  $('runmeta').innerHTML = run
    ? icon('calendar-days') +
      date(run.started) +
      '<span class="split"></span>' +
      icon('timer') +
      '<span id="elapsed">' +
      duration((run.ended || Date.now()) - run.started) +
      '</span>' +
      (active ? ' · ' + running + ' running' : '')
    : 'Choose New run or Run agent to get started.';
  const matching = reports.filter(
    (r) => run?.reports.includes(r.name) && r.updated <= run.ended + 1000,
  );
  const preferred = config.skills?.find((s) => 'workflow:' + s.id === run?.action)?.title;
  const report =
    matching.find((r) => r.name === preferred) ??
    matching.find((r) => r.name === 'Playwright') ??
    matching[0];
  $('controls').innerHTML = selected
    ? '<button id="latest">' + icon('arrow-left') + 'Latest</button>'
    : '';
  if (active)
    $('controls').innerHTML +=
      '<button id="stop" class="stop">' + icon('square') + 'Stop run</button>';
  else if (run)
    $('controls').innerHTML +=
      '<button id="again" ' +
      (busy ? 'disabled' : '') +
      '>' +
      icon('rotate-cw') +
      'Rerun</button>' +
      (report ? link(report) : '<a class="btn" href="#reports">' + icon('files') + 'Reports</a>');
  if ($('stop'))
    $('stop').onclick = () => post('stop', { id: run.id }).catch((e) => notice(e.message));
  if ($('again')) $('again').onclick = () => launch(run.action);
  if ($('latest'))
    $('latest').onclick = () => {
      selected = null;
      render();
    };
  $('count').textContent = total;
  table();
  chart();
  consoleView();
  icons();
}
setInterval(() => {
  if (run && !run.ended && $('elapsed')) {
    $('elapsed').textContent = duration(Date.now() - run.started);
    chart();
  }
}, 1000);
const statusIcons = {
  passed: 'circle-check',
  failed: 'circle-x',
  skipped: 'circle-minus',
  running: 'loader-circle',
  interrupted: 'circle-stop',
};
function table() {
  const filter = $('filter').value.toLowerCase();
  rows = (run?.tests || [])
    .filter(
      (t) =>
        (!filter || t.status === filter) &&
        (t.name + ' ' + t.project).toLowerCase().includes($('search').value.toLowerCase()),
    )
    .sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || b.at - a.at);
  $('rows').innerHTML = rows
    .map(
      (t, i) =>
        '<tr tabindex="0" data-row="' +
        i +
        '"><td title="' +
        esc(t.name) +
        '">' +
        icon(statusIcons[t.status], t.status) +
        esc(t.name.replace(/\s+@[\w-]+/g, '')) +
        '</td><td title="' +
        esc(t.project) +
        '">' +
        esc(t.project) +
        '</td><td>' +
        badge(t.status) +
        '</td><td>' +
        (t.status === 'running' ? '…' : duration(t.duration || 0)) +
        '</td></tr>',
    )
    .join('');
  $('empty').hidden = !!rows.length;
  $('empty').textContent = run?.tests.length
    ? 'No tests match your filters.'
    : busy
      ? 'Waiting for test events…'
      : 'No test events. See console output for command details.';
}
$('search').oninput = $('filter').onchange = () => {
  table();
  icons();
};
$('rows').onclick = (e) => {
  const row = e.target.closest('tr');
  if (!row) return;
  const t = rows[row.dataset.row];
  modal(
    'Test details',
    '<h2>' +
      esc(t.name) +
      '</h2><p class="meta">' +
      esc(t.project) +
      ' · ' +
      time(t.at) +
      ' · ' +
      duration(t.duration || 0) +
      ' · ' +
      (t.retry || 0) +
      ' retries</p><br>' +
      badge(t.status) +
      (t.error ? '<pre>' + esc(t.error) + '</pre>' : ''),
  );
};
$('history').onclick = async (e) => {
  const id = e.target.closest('[data-history]')?.dataset.history;
  if (!id) return;
  selected = id === state.run.id ? null : await fetch('/api/run/' + id).then((r) => r.json());
  $('filter').value = $('search').value = '';
  location.hash = 'overview';
};
document.onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.matches('tr')) e.target.click();
  if (e.key === 'Escape' && $('terminal').classList.contains('expanded')) $('expand').click();
};
function chart() {
  const el = $('chart'),
    w = el.clientWidth,
    h = el.clientHeight;
  if (!w || !h) return;
  const len = Math.max(
    4,
    Math.ceil(((run?.ended || Date.now()) - (run?.started || Date.now())) / 1000),
  );
  const step = Math.ceil(len / 42),
    n = Math.ceil(len / step);
  const data = Array(n).fill(0);
  for (const t of run?.tests || [])
    if (['passed', 'failed', 'skipped'].includes(t.status))
      data[Math.max(0, Math.min(n - 1, Math.floor((t.at - run.started) / 1000 / step)))] +=
        1 / step;
  const max = Math.max(4, Math.ceil(Math.max(...data) / 4) * 4);
  const x = (i) => 25 + ((w - 40) * i) / n,
    y = (v) => h - 22 - ((h - 30) * v) / max;
  let grid = '',
    d = 'M ' + x(0) + ' ' + y(0);
  for (let i = 0; i <= 4; i++) {
    const v = (i * max) / 4;
    grid +=
      '<text x="1" y="' +
      (y(v) + 4) +
      '">' +
      v +
      '</text><path d="M25 ' +
      y(v) +
      ' H' +
      (w - 15) +
      '" stroke="#e7e8f2" stroke-dasharray="3 4"/>';
  }
  const ticks = Math.min(n, w > 400 ? 6 : 4);
  for (let i = 0; i <= ticks; i++) {
    const sec = Math.round((i * step * n) / ticks);
    grid +=
      '<text x="' +
      x((i * n) / ticks) +
      '" y="' +
      (h - 2) +
      '" text-anchor="middle">' +
      Math.floor(sec / 60) +
      ':' +
      String(sec % 60).padStart(2, '0') +
      '</text>';
  }
  data.forEach((v, i) => {
    const mid = x(i + 0.5);
    d +=
      ' C' + mid + ' ' + y(data[i - 1] || 0) + ' ' + mid + ' ' + y(v) + ' ' + x(i + 1) + ' ' + y(v);
  });
  el.innerHTML =
    '<svg width="100%" height="100%" role="img" aria-label="Completed tests per second"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#7762ff" stop-opacity=".27"/><stop offset="1" stop-color="#826dff" stop-opacity=".015"/></linearGradient></defs>' +
    grid +
    '<path d="' +
    d +
    ' L' +
    x(n) +
    ' ' +
    y(0) +
    ' H25 Z" fill="url(#fill)"/><path d="' +
    d +
    '" stroke="#6552ec" stroke-width="2.4" fill="none"/><circle cx="' +
    x(n) +
    '" cy="' +
    y(data[n - 1]) +
    '" r="4" style="fill:#6552ec;stroke:white;stroke-width:1.5"/></svg>';
  el.onmousemove = (e) => {
    const pos = e.clientX - el.getBoundingClientRect().left;
    const i = Math.min(n - 1, Math.max(0, Math.round(((pos - 25) * n) / (w - 40)) - 1));
    $('tip').style.left = Math.min(w - 106, Math.max(4, pos - 28)) + 'px';
    $('tip').textContent =
      i * step + '–' + (i + 1) * step + 's · ' + Number(data[i].toFixed(2)) + ' tests/s';
    $('tip').hidden = false;
  };
  el.onmouseleave = () => ($('tip').hidden = true);
}
new ResizeObserver(chart).observe($('chart'));
function consoleView() {
  const el = $('output');
  const lines = run?.lines || [];
  const fromResults = run?.id.startsWith('import-');
  const testLines =
    run?.tests
      .slice(-300)
      .map(
        (t) =>
          '<div><span class="time">' +
          time(t.at) +
          '</span> <span class="' +
          t.status +
          '">' +
          { passed: 'PASS', failed: 'FAIL', skipped: 'SKIP', running: 'RUN', interrupted: 'STOP' }[
            t.status
          ] +
          '</span> <span class="project">[' +
          esc(t.project) +
          ']</span> ' +
          esc(t.name) +
          '</div>',
      ) || [];
  const raw = lines.map(
    (s) =>
      '<div class="' +
      (/error|fail|✘/i.test(s) &&
      !s.includes('0 unexpected failures') &&
      !s.startsWith('Failure investigation running')
        ? 'failed'
        : /✓|✔|passed/.test(s)
          ? 'passed'
          : /^\$/.test(s)
            ? 'cmd'
            : '') +
      '">' +
      esc(s) +
      '</div>',
  );
  const events = fromResults || (!rawMode && testLines.length && run?.action !== 'agent');
  $('mode').hidden = !!fromResults || !testLines.length || run?.action === 'agent';
  $('mode').textContent = events ? 'Raw output' : 'Test events';
  el.innerHTML = events
    ? testLines.join('') + (run?.ended && raw.length ? raw.at(-1) : '')
    : raw.join('');
  if (!el.innerHTML) el.textContent = 'Waiting for a command…';
  $('consoleState').innerHTML =
    '<b class="' +
    (busy && !selected ? 'online' : '') +
    '"></b>' +
    (fromResults
      ? 'Imported test events'
      : run
        ? run.ended
          ? 'Run ' + run.status
          : 'Streaming output'
        : 'Ready');
  $('lineCount').textContent = el.childElementCount + ' lines';
  if (follow) el.scrollTop = el.scrollHeight;
}
$('mode').onclick = () => {
  rawMode = !rawMode;
  consoleView();
};
$('follow').onclick = () => {
  follow = !follow;
  $('follow').classList.toggle('active', follow);
  if (follow) $('output').scrollTop = $('output').scrollHeight;
};
$('copy').onclick = async () => {
  await navigator.clipboard.writeText($('output').innerText);
  notice('Console copied');
};
$('expand').onclick = () => {
  $('terminal').classList.toggle('expanded');
  if (follow) $('output').scrollTop = $('output').scrollHeight;
};
route();
const hasContainers = config.actions.some((a) => a.group === 'Docker');
$('docker').hidden = false;
$('docker').onclick = () =>
  hasContainers
    ? launch('docker:api')
    : modal(
        'Docker',
        '<p>Restart this dashboard with <code>npx qualiora orbit</code> to load the container controls.</p>',
      );
$('launch').onclick = () => launch('test');
$('agent').onclick = () => launch('agent:demo');
function launch(id) {
  const group = config.actions.find((a) => a.id === id)?.group;
  const agent = group === 'Agent';
  const docker = group === 'Docker';
  const options = config.actions.filter((a) =>
    docker ? a.group === 'Docker' : (a.group === 'Agent') === agent && a.group !== 'Docker',
  );
  const groups = [...new Set(options.map((a) => a.group))];
  modal(
    docker ? 'Docker · Qualiora' : agent ? 'Run agent' : 'New run',
    '<form id="form">' +
      (docker
        ? '<div id="engine" class="engine" role="status"><div id="engineStatus">Connecting to Docker…</div><button type="button" id="refreshEngine" class="icon" aria-label="Refresh engine status">' +
          icon('refresh-cw') +
          '</button></div>'
        : '') +
      '<div class="quick">' +
      (docker
        ? [
            ['docker:api', 'braces', 'API'],
            ['docker:ui', 'monitor', 'UI'],
            ['docker:bdd', 'list-checks', 'BDD'],
            ['qa:docker', 'database', 'Booking'],
          ]
        : agent
          ? [
              ['agent:demo', 'bot', 'Offline'],
              ['agent', 'sparkles', 'Live agent'],
              ['agent:scenarios', 'wand-sparkles', 'Generate'],
              ['agent:review', 'clipboard-check', 'Review'],
            ]
          : [
              ['test', 'layers', 'Default'],
              ['test:smoke', 'zap', 'Smoke'],
              ['test:api', 'braces', 'API'],
              ['test:bdd', 'list-checks', 'BDD'],
            ]
      )
        .map(
          ([key, i, t]) =>
            '<button type="button" data-quick="' + key + '">' + icon(i) + t + '</button>',
        )
        .join('') +
      '</div><label>' +
      (docker ? 'Container action' : agent ? 'Agent workflow' : 'Test suite or action') +
      '<select id="action">' +
      groups
        .map(
          (g) =>
            '<optgroup label="' +
            g +
            '">' +
            options
              .filter((a) => a.group === g)
              .map(
                (a) =>
                  '<option value="' +
                  a.id +
                  '" ' +
                  (id === a.id ? 'selected' : '') +
                  '>' +
                  esc(a.title) +
                  '</option>',
              )
              .join('') +
            '</optgroup>',
        )
        .join('') +
      '</select></label><div id="extra"></div><p id="warning" class="failed"></p><div class="actions"><button type="button" id="cancel">Cancel</button><button class="primary" id="submit">' +
      icon(docker ? 'container' : agent ? 'sparkles' : 'play') +
      (docker ? 'Run in Docker' : agent ? 'Start workflow' : 'Start run') +
      '</button></div></form>',
  );
  $('cancel').onclick = () => $('dialog').close();
  let engine;
  async function refreshEngine() {
    const status = $('engineStatus');
    const refresh = $('refreshEngine');
    refresh.disabled = true;
    $('submit').disabled = true;
    status.textContent = 'Checking Docker Engine…';
    try {
      const response = await fetch('/api/docker');
      if (!response.ok) throw Error();
      engine = await response.json();
    } catch {
      engine = {};
    }
    if (!status.isConnected) return;
    status.innerHTML = engine.engine
      ? '<strong>Docker Engine ' +
        esc(engine.engine) +
        '</strong><small>Compose ' +
        esc(engine.compose || 'unavailable') +
        ' · ' +
        esc(engine.image) +
        (engine.built ? ' cached' : ' builds on first run') +
        '</small>'
      : '<strong>Docker unavailable</strong><small>Start Docker Desktop or Docker Engine, then refresh.</small>';
    $('engine').classList.toggle('ready', !!engine.engine);
    refresh.disabled = false;
    customize();
  }
  let reviewedId;
  let provider = config.generation?.provider;
  function customize() {
    const a = options.find((a) => a.id === $('action').value);
    for (const button of document.querySelectorAll('[data-quick]'))
      button.classList.toggle('chosen', button.dataset.quick === a.id);
    const canSelect =
      !!config.generationModels && ['agent:scenarios', 'eval:benchmark'].includes(a.id);
    const gen = canSelect
      ? { provider, model: config.generationModels[provider], hasKey: config.live }
      : config.generation || { provider: 'codex', model: config.model };
    const via = gen.provider === 'openai' ? 'OpenAI API' : 'Codex CLI';
    const missing = gen.provider === 'openai' && !gen.hasKey;
    const help = {
      'workflow:pipeline':
        'Generate local listing and UI drafts, inspect repairs and analyse test evidence. New drafts wait for review. Local by default. Live generation sends cases and gaps to the configured provider for up to two paid calls.',
      'workflow:trace':
        'Map the latest test summary to knowledge/requirements.json or upload an array of {id, title, owner}. Export Jira CSV and review GitHub drafts locally. No tickets are submitted.',
      'workflow:flakes':
        'Compare the latest 100 Playwright runs by test, project and environment. Older issue-only records are shown separately.',
      'workflow:heal':
        'Compare failed UI draft checks with a fresh local scan. Applying selected proposals creates a new draft and preserves the original. Approve the revised checks in UI exploration.',
      'workflow:explore':
        'Discover visible headings, buttons and links across three local pages. Review the generated checks before execution.',
      'workflow:failures':
        'Inspect the latest test summary. Live analysis sends redacted failure text to OpenAI and may incur charges.',
      'workflow:coverage':
        'Select a listings draft or start with an empty plan. Local generation uses business rules. Live generation sends cases and gaps to your configured provider for up to two paid calls.',
      'workflow:contract':
        'Compare operations and required inputs with the previous version of this service. Imported servers are never contacted.',
      'agent:demo':
        'Local, no API key. Discover smoke tests, execute them, then inspect the results.',
      agent: config.live
        ? 'Uses ' +
          config.model +
          '. Your goal and tool results may be sent to OpenAI. Model usage may incur charges.'
        : 'Set OPENAI_API_KEY in .env and restart the dashboard to enable live investigations.',
      'agent:scenarios': missing
        ? 'Set OPENAI_API_KEY in the project .env and restart Orbit.'
        : 'Uses ' +
          via +
          ' (' +
          gen.model +
          '). May incur charges. Creates an unapproved draft. Then choose Review scenarios.',
      'agent:review':
        'Build a local editor from the selected draft. Open the report to review, edit and download your approved JSON.',
      'agent:execute':
        'Choose an approved JSON download from Scenario review. Runs against an isolated local listings API.',
      'agent:generate': 'Choose an approved JSON download. Regenerates lab/suite.spec.ts.',
      'eval:benchmark': missing
        ? 'Set OPENAI_API_KEY in the project .env and restart Orbit.'
        : 'Uses ' + via + ' for multiple live model calls. This can incur charges.',
      'eval:regression': 'Runs the reviewed cases promoted to lab/approved.',
      probes:
        'Run eight controls, then check for detection of three deliberately altered responses.',
      'docker:status':
        'Check the local engine, Compose and the Qualiora image without running tests.',
      'docker:build':
        'Build qualiora:local from the current project and locked dependencies. The first build downloads the Playwright image.',
      'qa:docker':
        'Builds the isolated Docker stack and removes its temporary test resources after the run.',
      'test:production:smoke':
        'Read-only GET request to the configured deployment health endpoint.',
      'test:android':
        'Uses the configured Android device. Launching Chrome can interrupt its current session.',
    };
    $('warning').textContent = '';
    $('submit').disabled =
      (a.id === 'agent' && !config.live) ||
      (missing && ['agent:scenarios', 'eval:benchmark'].includes(a.id));
    if (docker) {
      $('submit').disabled =
        !engine ||
        (!engine.engine && a.id !== 'docker:status') ||
        (a.id === 'qa:docker' && !engine.compose);
      if (a.id === 'qa:docker' && engine?.engine && !engine.compose)
        $('warning').textContent = 'Booking requires the Docker Compose plugin.';
      $('submit').textContent =
        a.id === 'docker:build'
          ? 'Build image'
          : a.id === 'docker:status'
            ? 'Check status'
            : 'Run in Docker';
    }
    const review = state.uiDraft;
    const repair = state.repair;
    reviewedId = a.id === 'workflow:heal' ? repair?.id : review?.id;
    $('extra').innerHTML =
      (a.id === 'workflow:trace'
        ? '<label>Optional requirement catalog<input type="file" id="reqfile" accept=".json"></label>'
        : '') +
      (a.id === 'workflow:heal' && repair?.changes?.length && repair.source === review?.id
        ? '<label>Action<select id="reviewMode"><option value="">Scan for repairs</option><option value="apply">Apply all reviewed changes to a new draft</option></select></label><div id="reviewChecks" hidden><pre>' +
          esc(JSON.stringify(repair.changes, null, 2)) +
          '</pre><label>Reviewed by<input id="reviewer" maxlength="80"></label></div>'
        : '') +
      (a.id === 'workflow:explore' && review
        ? '<label>Action<select id="reviewMode"><option value="">Explore and draft</option><option value="execute">Approve and run current checks</option></select></label><div id="reviewChecks" hidden><pre>' +
          esc(review.code) +
          '</pre><label>Reviewed by<input id="reviewer" maxlength="80"></label></div>'
        : '') +
      (config.skills &&
      config.live &&
      (['Playwright', 'Cucumber'].includes(a.group) ||
        ['agent:execute', 'workflow:explore', 'workflow:pipeline', 'workflow:failures'].includes(
          a.id,
        ))
        ? '<label>Failure analysis<select id="ai"><option value="local">Local evidence only</option><option value="ai">Send redacted errors to OpenAI on failure · paid</option></select></label>'
        : '') +
      (a.id === 'workflow:pipeline'
        ? '<label>Test evidence<select id="suiteMode"><option value="api">Run local API suite</option><option value="smoke">Run local smoke suite</option><option value="latest">Use latest summary</option></select></label>'
        : '') +
      (['workflow:pipeline', 'workflow:coverage'].includes(a.id)
        ? '<label>Seed draft<select id="seed"><option value="">Empty plan</option>' +
          (state.drafts || []).map((f) => '<option>' + esc(f) + '</option>').join('') +
          '</select></label><label>Gap generation<select id="gapMode"><option value="local">Local rules</option><option value="live">Live · ' +
          esc(config.generation.provider) +
          '</option></select></label>'
        : '') +
      (a.id === 'workflow:contract'
        ? '<label>Contract source<select id="source"><option value="local">Local listings</option><option value="file">Upload JSON or YAML</option>' +
          (config.remoteSpec ? '<option value="remote">Configured HTTPS URL</option>' : '') +
          '</select></label><label id="uploadSpec" hidden>OpenAPI file<input id="spec" type="file" accept=".json,.yaml,.yml"></label>'
        : '') +
      (canSelect
        ? '<label>Provider for this run<select id="provider"><option value="codex">Codex CLI</option><option value="openai">OpenAI API</option></select></label>'
        : '') +
      (a.id === 'agent'
        ? '<label>Investigation goal<textarea id="goal" maxlength="8000" required>Run the smoke suite and summarize the results. Identify failures and suggest next steps.</textarea></label>'
        : '') +
      (a.id === 'agent:review'
        ? '<label>Scenario draft<select id="draft"><option value="">Offline control cases</option>' +
          state.drafts.map((f) => '<option>' + esc(f) + '</option>').join('') +
          '</select></label>'
        : '') +
      (['agent:generate', 'agent:execute'].includes(a.id)
        ? '<label>Approved JSON<input id="record" type="file" accept=".json" required></label>'
        : '') +
      '<p>' +
      esc(
        help[a.id] ||
          (docker
            ? 'Build from current files, then run in a disposable container with network access disabled. Reports stay in artifacts. Browser runs exclude visual snapshots.'
            : a.group === 'Environments'
              ? 'Uses your configured disposable test environment. Creates and deletes test data.'
              : 'Runs in your local workspace.'),
      ) +
      '</p><pre>' +
      esc(
        (canSelect ? 'SCENARIO_PROVIDER=' + provider + ' ' : '') +
          'npx qualiora ' +
          (a.id === 'qa:docker' ? 'docker booking' : a.script) +
          (a.args.length ? ' ' + a.args.join(' ') : ''),
      ) +
      '</pre>';
    if ($('reviewMode'))
      $('reviewMode').onchange = () => {
        $('reviewChecks').hidden = !$('reviewMode').value;
        $('reviewer').required = !!$('reviewMode').value;
      };
    if ($('source'))
      $('source').onchange = () => {
        $('spec').required = $('source').value === 'file';
        $('uploadSpec').hidden = !$('spec').required;
      };
    if (canSelect) {
      $('provider').value = provider;
      $('provider').onchange = () => {
        provider = $('provider').value;
        customize();
        $('provider').focus();
      };
    }
  }
  for (const button of document.querySelectorAll('[data-quick]'))
    button.onclick = () => {
      $('action').value = button.dataset.quick;
      customize();
    };
  if (docker) {
    $('refreshEngine').onclick = refreshEngine;
    void refreshEngine();
  }
  $('action').onchange = customize;
  customize();
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    $('submit').disabled = true;
    try {
      const data = {
        provider: $('provider')?.value,
        action: $('action').value,
        goal: $('goal')?.value,
        draft: $('draft')?.value,
      };
      data.input = {
        mode: $('reviewMode')?.value || undefined,
        id: $('reviewMode')?.value ? reviewedId : undefined,
        reviewer: $('reviewer')?.value || undefined,
        suite: $('suiteMode')?.value,
        ai: $('ai')?.value === 'ai',
        draft: $('seed')?.value,
        live: $('gapMode')?.value === 'live',
        source: $('source')?.value,
      };
      if ($('reqfile')?.files.length)
        data.input.requirements = JSON.parse(await $('reqfile').files[0].text());
      if (data.input.source === 'file') data.input.spec = await $('spec').files[0].text();
      if ($('record')) data.record = JSON.parse(await $('record').files[0].text());
      await post('start', data);
      selected = null;
      rawMode = [
        'agent',
        'agent:demo',
        'workflow:pipeline',
        'eval:benchmark',
        'check',
        'check:phase',
        'stress',
        'soak',
        'spike',
        'test:performance',
      ].includes(data.action);
      follow = true;
      $('follow').classList.add('active');
      $('filter').value = $('search').value = '';
      $('scroll').scrollTop = 0;
      $('dialog').close();
      location.hash = 'overview';
      window.scrollTo(0, 0);
      render();
    } catch (error) {
      $('warning').textContent = error.message;
      $('submit').disabled = false;
    }
  };
}
