import { publish } from '../qa/live.js';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { api } from '../lab/api.js';
import { z } from 'zod';
const profile = z.enum(['load', 'stress', 'spike', 'soak']).parse(process.argv[2] ?? 'load');
const limit = z.coerce
  .number()
  .positive()
  .finite()
  .parse(process.env.P95_MS ?? 500);
const stages = { load: [8], stress: [8, 16, 32, 64], spike: [2, 64, 2], soak: [8] }[profile];
const server = api().listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No listener');
  const url = 'http://127.0.0.1:' + address.port + '/v1/listings?maxPrice=100000';
  const results = [];
  publish({ total: stages.length });
  for (const clients of stages) {
    const meta = {
      id: 'stage-' + results.length,
      project: 'Performance',
      name: profile + ' · ' + clients + ' concurrent clients',
    };
    publish({ ...meta, status: 'running' });
    const timings: number[] = [];
    let errors = 0;
    const start = performance.now();
    const timer = setInterval(
      () =>
        console.log(
          profile,
          Math.floor((performance.now() - start) / 1000) + 's',
          timings.length,
          'requests',
          errors,
          'errors',
        ),
      3000,
    ).unref();
    await Promise.all(
      Array.from({ length: clients }, async () => {
        for (let i = 0; profile === 'soak' ? performance.now() - start < 300000 : i < 25; i++) {
          const at = performance.now();
          try {
            const response = await fetch(url, {
              signal: AbortSignal.timeout(3000),
              redirect: 'error',
            });
            if (!response.ok || (await response.json()).total !== 2) errors++;
          } catch {
            errors++;
          }
          timings.push(performance.now() - at);
          if (profile === 'soak') await pause(100);
        }
      }),
    );
    clearInterval(timer);
    const seconds = (performance.now() - start) / 1000;
    timings.sort((a, b) => a - b);
    const percentile = (p: number) =>
      Math.round(timings[Math.ceil(timings.length * p) - 1]! * 100) / 100;
    const p95 = percentile(0.95);
    results.push({
      clients,
      requests: timings.length,
      errors,
      rps: Math.round(timings.length / seconds),
      p50: percentile(0.5),
      p95,
      p99: percentile(0.99),
      limit,
    });
    const failed = errors > 0 || p95 > limit;
    publish({
      ...meta,
      duration: seconds * 1000,
      status: failed ? 'failed' : 'passed',
      name: meta.name + ' · P95 ' + p95 + 'ms',
      error: failed ? errors + ' errors, P95 ' + p95 + 'ms (budget ' + limit + 'ms)' : undefined,
    });
    if (failed) process.exitCode = 1;
  }
  console.table(results);
  await mkdir('artifacts/performance', { recursive: true });
  await writeFile(
    'artifacts/performance/' + profile + '.json',
    JSON.stringify({ profile, results }, null, 2),
  );
} finally {
  server.close();
}
