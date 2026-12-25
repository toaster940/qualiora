import { spawn } from 'node:child_process';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarios } from '../../lab/schema.js';
import { randomUUID } from 'node:crypto';
import { redact } from '../reporters/quality.js';
import { z } from 'zod';

import { listingsContext } from '../agent/skills.js';
export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cli = resolve(projectRoot, 'node_modules/@playwright/test/cli.js');
export const suiteSchema = z.enum(['smoke', 'api', 'ui', 'bdd']);
const suiteArgs = {
  smoke: ['--grep', '@smoke'],
  api: ['--project=api'],
  ui: ['--project=chromium'],
};
let running = false;
export const definitions = {
  listings_context: {
    description:
      'Read the synthetic listings OpenAPI contract, test conventions and business rules before proposing tests.',
    schema: z.strictObject({}),
  },
  propose_scenarios: {
    description:
      'Save unapproved synthetic listings cases as a JSON array string. No executable code or approvals.',
    schema: z.strictObject({ casesJson: z.string().min(2).max(30000) }),
  },
  quality_history: {
    description: 'Read the latest ten Playwright run metrics and recurring failure evidence.',
    schema: z.strictObject({}),
  },
  list_tests: {
    description: 'List test cases for a fixed suite; does not execute tests.',
    schema: z.object({ suite: suiteSchema }).strict(),
  },
  run_tests: {
    description:
      'Run a fixed local UI, API or Cucumber suite; returns actual exit status and bounded output. Never changes tests.',
    schema: z.object({ suite: suiteSchema }).strict(),
  },
  read_summary: {
    description: 'Read the latest local test summary. Missing report is returned explicitly.',
    schema: z.object({}).strict(),
  },
} as const;
export type ToolName = keyof typeof definitions;
export const toolNames = Object.keys(definitions) as ToolName[];

async function command(args: string[], timeoutMs = 180_000, entry = [cli, 'test']) {
  return new Promise<{ exitCode: number | null; timedOut: boolean; output: string }>(
    (resolvePromise, reject) => {
      const child = spawn(process.execPath, [...entry, ...args], {
        cwd: projectRoot,
        shell: false,
        windowsHide: true,
        env: {
          ...process.env,
          OPENAI_API_KEY: '',
          TEST_ENV: 'local',
          BASE_URL: 'http://127.0.0.1:4173',
          PORT: '4173',
          EDITOR_EMAIL: '',
          EDITOR_PASSWORD: '',
          VIEWER_EMAIL: '',
          VIEWER_PASSWORD: '',
          FORCE_COLOR: '0',
          PLAYWRIGHT_HTML_OPEN: 'never',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      let timedOut = false;
      const append = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-24_000);
      };
      child.stdout.on('data', append);
      child.stderr.on('data', append);
      const timer = setTimeout(() => {
        timedOut = true;
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore',
            shell: false,
          }).on('error', () => child.kill());
        } else child.kill('SIGTERM');
      }, timeoutMs);
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('close', (exitCode) => {
        clearTimeout(timer);
        resolvePromise({ exitCode, timedOut, output: redact(output) });
      });
    },
  );
}

export async function executeTool(name: string, raw: unknown): Promise<unknown> {
  if (!Object.hasOwn(definitions, name)) throw new Error(`Unknown tool: ${name}`);
  const tool = name as ToolName;
  const args = definitions[tool].schema.parse(raw);
  if (tool === 'listings_context') {
    return listingsContext();
  }
  if (tool === 'propose_scenarios' && 'casesJson' in args) {
    const cases = scenarios.parse(JSON.parse(args.casesJson as string));
    const file = 'artifacts/lab/' + randomUUID() + '.draft.json';
    await mkdir(resolve(projectRoot, 'artifacts/lab'), { recursive: true });
    await writeFile(
      resolve(projectRoot, file),
      JSON.stringify(
        { model: 'agent tool', version: 3, proposed: cases.length, approved: false, cases },
        null,
        2,
      ),
      { flag: 'wx' },
    );
    return { file, approved: false, review: 'npm run agent:review -- ' + file };
  }
  if (tool === 'quality_history') {
    const dir = resolve(projectRoot, 'artifacts/history');
    const files = await readdir(dir).catch((e) => {
      if (e.code === 'ENOENT') return [] as string[];
      throw e;
    });
    return Promise.all(
      files
        .filter((f) => f.endsWith('.json'))
        .sort()
        .slice(-10)
        .map(async (file) => {
          const r = JSON.parse(await readFile(resolve(dir, file), 'utf8'));
          return { date: r.date, stats: r.stats, issues: r.issues.slice(0, 10) };
        }),
    );
  }
  if (tool === 'read_summary') {
    try {
      const summary = JSON.parse(
        await readFile(resolve(projectRoot, 'artifacts/summary.json'), 'utf8'),
      );
      return {
        ...summary,
        tests: summary.tests
          .sort(
            (a: { status: string }, b: { status: string }) =>
              Number(a.status === 'passed') - Number(b.status === 'passed'),
          )
          .slice(0, 100),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return { status: 'missing', message: 'Run tests first.' };
      throw error;
    }
  }
  if (running) throw new Error('A tool test command is already running. Retry after completion.');
  running = true;
  try {
    const { suite } = args as { suite: z.infer<typeof suiteSchema> };
    if (suite === 'bdd') {
      return await command(
        tool === 'list_tests' ? ['--dry-run', '--format', 'pretty'] : [],
        tool === 'list_tests' ? 30_000 : 180_000,
        ['--import', 'tsx', resolve(projectRoot, 'scripts/cucumber.ts')],
      );
    }
    return await command(
      [...suiteArgs[suite], ...(tool === 'list_tests' ? ['--list', '--reporter=list'] : [])],
      tool === 'list_tests' ? 30_000 : 180_000,
    );
  } finally {
    running = false;
  }
}
