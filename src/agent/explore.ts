import { chromium, type Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { publish } from '../../qa/live.js';
import { ensureDemoService } from '../support/demo-service.js';
import { env } from '../config/env.js';
import { digest, latest, save } from './store.js';
import { afterRun } from './failures.js';
import { redact } from '../reporters/quality.js';
const routes = ['/', '/components.html', '/payment.html'] as const;
export const locator = z.object({
  route: z.enum(routes),
  role: z.enum(['heading', 'button', 'link']),
  name: z.string().min(1).max(120),
});
export type Check = z.infer<typeof locator>;
export function discover(route: Check['route'], snapshot: string) {
  const checks: Check[] = [];
  for (const match of snapshot.matchAll(/^\s*- (heading|button|link) ("(?:[^"\\]|\\.)+")/gm)) {
    const check = locator.safeParse({ route, role: match[1], name: JSON.parse(match[2]!) });
    if (check.success) checks.push(check.data);
  }
  return checks.filter(
    (c) => checks.filter((d) => d.name === c.name && d.role === c.role).length === 1,
  );
}
async function session<T>(action: (page: Page) => Promise<T>) {
  if (env.TEST_ENV !== 'local') throw Error('Exploration requires the local demo');
  const service = await ensureDemoService();
  try {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ baseURL: env.BASE_URL, serviceWorkers: 'block' });
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === env.BASE_URL ? route.continue() : route.abort(),
      );
      page.setDefaultTimeout(5000);
      return await action(page);
    } finally {
      await browser.close();
    }
  } finally {
    await service.stop();
  }
}
const target = (page: Page, c: Check) => page.getByRole(c.role, { name: c.name, exact: true });
export function uiDraft(checks: Check[]) {
  const tests = z.array(locator).min(1).max(80).parse(checks);
  const code = [
    "import {test,expect} from '@playwright/test';",
    ...tests.map(
      (c) =>
        'test(' +
        JSON.stringify([c.route, c.role, c.name].join(' ')) +
        ', async ({page}) => { await page.goto(' +
        JSON.stringify(c.route) +
        '); await expect(page.getByRole(' +
        JSON.stringify(c.role) +
        ', ' +
        JSON.stringify({ name: c.name, exact: true }) +
        ')).toBeVisible(); });',
    ),
  ].join('\n');
  return { id: digest(tests), approved: false, tests, code };
}
export async function explore() {
  return session(async (page) => {
    const checks: Check[] = [];
    for (const path of routes) {
      const response = await page.goto(path);
      if (!response?.ok()) throw Error('Cannot load ' + path);
      const candidates = discover(path, await page.ariaSnapshot());
      const before = checks.length;
      for (const c of candidates.slice(0, 24)) {
        if ((await target(page, c).count()) === 1 && (await target(page, c).isVisible()))
          checks.push(c);
      }
      if (before === checks.length) throw Error('No stable controls discovered at ' + path);
      console.log(path, checks.length - before, 'unique visible controls');
    }
    return uiDraft(checks);
  });
}
export function reviewed(id?: string, reviewer?: string) {
  const draft = latest<ReturnType<typeof uiDraft>>('explore');
  if (!draft || !reviewer?.trim() || !id || uiDraft(draft.tests).id !== id)
    throw Error('Review the current UI draft and provide your name');
  return uiDraft(draft.tests);
}
export async function executeUI(id?: string, reviewer?: string) {
  const draft = reviewed(id, reviewer);
  const results = await session(async (page) => {
    const tests = [];
    publish({ total: draft.tests.length });
    for (const c of draft.tests) {
      const title = [c.route, c.role, c.name].join(' ');
      const event = { id: randomUUID(), name: title, project: 'UI draft' };
      publish({ ...event, status: 'running' });
      let error: string | undefined;
      try {
        const response = await page.goto(c.route);
        if (!response?.ok()) throw Error('Failed to load ' + c.route);
        await expect(target(page, c)).toBeVisible({ timeout: 2000 });
      } catch (e) {
        error = redact(String(e)).slice(0, 1000);
      }
      const status = error ? 'failed' : 'passed';
      publish({ ...event, status, error });
      tests.push({
        ...c,
        title,
        id: digest(c),
        project: event.project,
        status,
        errors: error ? [error] : [],
      });
    }
    return tests;
  });
  const failed = results.filter((t) => t.status === 'failed').length;
  const report = {
    date: new Date().toISOString(),
    id,
    reviewer,
    tests: results,
    status: failed ? 'failed' : 'passed',
  };
  save('ui-results', report);
  await afterRun(report);
  if (failed) process.exitCode = 1;
  console.log(results.length - failed, 'passed', failed, 'failed');
  return report;
}
