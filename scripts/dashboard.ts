import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const runs = readdirSync('artifacts/history')
  .filter((n) => n.endsWith('.json'))
  .sort()
  .slice(-100)
  .map((n) => JSON.parse(readFileSync('artifacts/history/' + n, 'utf8')));
const repeat = new Map<string, { title: string; owner: string; count: number }>();
for (const run of runs)
  for (const issue of run.issues) {
    const row = repeat.get(issue.id) ?? { title: issue.title, owner: issue.owner, count: 0 };
    row.count++;
    repeat.set(issue.id, row);
  }
const escape = (v: unknown) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
function table(rows: Record<string, unknown>[]) {
  if (!rows.length) return '<p>No records</p>';
  return (
    '<table><tr>' +
    Object.keys(rows[0]!)
      .map((k) => '<th>' + escape(k) + '</th>')
      .join('') +
    '</tr>' +
    rows
      .map(
        (row) =>
          '<tr>' +
          Object.values(row)
            .map((v) => '<td>' + escape(v) + '</td>')
            .join('') +
          '</tr>',
      )
      .join('') +
    '</table>'
  );
}
writeFileSync(
  'artifacts/quality.html',
  `<!doctype html><meta charset=utf-8><title>Qualiora · Quality history</title><style>body{font:16px system-ui;margin:5%;color:#15324b}table{border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #ccc}th{background:#15324b;color:white}</style><h1>Qualiora · Playwright quality history</h1><h2>Failures and retries by test</h2>${table([...repeat.values()].sort((a, b) => b.count - a.count))}<h2>Latest runs and shards</h2>${table(runs.reverse().map((r) => ({ UTC: r.date, environment: r.environment ?? 'local', projects: r.projects ?? '—', shard: r.shard ?? '—', status: r.status, seconds: (r.durationMs / 1000).toFixed(1), ...r.stats, firstPass: r.stats.firstPass.toFixed(2) + '%', flakeRate: r.stats.flakeRate.toFixed(2) + '%' })))}`,
);
