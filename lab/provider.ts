import { listingsContext, skill } from '../src/agent/skills.js';
import { apiErrorMessage } from '../src/agent/api-error.js';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scenarios } from './schema.js';
import OpenAI from 'openai';
import { generationSettings, codexExecutable } from './generation.js';
import { redact } from '../src/reporters/quality.js';

const read = (path: string) => readFileSync(path, 'utf8');
function fromCli(prompt: string, model: string) {
  const dir = mkdtempSync(join(tmpdir(), 'listings-'));
  try {
    const result = spawnSync(
      codexExecutable(),
      [
        'exec',
        '--ephemeral',
        '--ignore-user-config',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '-c',
        'features.shell_tool=false',
        '-c',
        'model_reasoning_effort="low"',
        '-m',
        model,
        '--json',
        '-o',
        'answer',
        '-',
      ],
      {
        env: { ...process.env, OPENAI_API_KEY: '' },
        input: prompt,
        cwd: dir,
        killSignal: 'SIGKILL',
        timeout: 120000,
        encoding: 'utf8',
        maxBuffer: 4000000,
      },
    );
    if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT')
      throw Error(
        'Codex CLI unavailable. Set OPENAI_API_KEY in the project .env for direct API generation or set CODEX_BIN to an executable path. Restart Orbit after changes.',
      );
    const events =
      result.stdout
        ?.trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)) ?? [];
    if (result.status !== 0)
      throw Error(
        result.error?.message ??
          events.findLast((e) => e.type === 'error')?.message ??
          result.stderr.slice(-400),
      );

    return {
      cases: scenarios.parse(JSON.parse(read(join(dir, 'answer')))),
      usage: events.findLast((e) => e.usage)?.usage,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function fromApi(prompt: string, model: string) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw Error('Set OPENAI_API_KEY in the project .env and restart Orbit.');
  const client = new OpenAI({ apiKey, timeout: 120000, maxRetries: 0 });
  const response = await client.responses.create({
    model,
    store: false,
    input: prompt,
    text: { format: { type: 'json_object' } },
  });
  if (response.status !== 'completed' || !response.output_text)
    throw Error('OpenAI returned no complete scenario draft. Check the model and response limits.');
  const output = JSON.parse(response.output_text);
  return {
    cases: scenarios.parse(Array.isArray(output) ? output : output?.cases),
    usage: response.usage,
  };
}

function errorMessage(error: unknown) {
  if (error instanceof OpenAI.APIError) return apiErrorMessage(error);
  if (error instanceof SyntaxError) return 'Invalid JSON from scenario provider.';
  const message = String(error);
  const secret = process.env.OPENAI_API_KEY?.trim();
  return redact(secret ? message.replaceAll(secret, '[redacted]') : message).slice(0, 500);
}

export async function supplement(context: string) {
  const { provider, model } = generationSettings();
  const prompt = [...listingsContext(), context].join('\n');
  if (provider === 'codex') return fromCli(prompt, model).cases;
  return (
    await fromApi(
      prompt.replace('Return a JSON array only.', 'Return a JSON object with a cases array.'),
      model,
    )
  ).cases;
}
export async function draft(version: number, model = generationSettings().model) {
  const { provider } = generationSettings();
  const start = Date.now();
  const path = 'artifacts/lab/' + start + '-' + version + '.draft.json';
  mkdirSync('artifacts/lab', { recursive: true });
  const basePrompt = [skill('scenarios').instructions, ...listingsContext(version)].join('\n');
  const prompt =
    provider === 'openai'
      ? basePrompt.replace(
          'Return a JSON array only.',
          'Return a JSON object with one key "cases" containing the requested array.',
        )
      : basePrompt;
  const meta = {
    provider,
    version,
    model,
    promptId: createHash('sha256').update(prompt).digest('hex'),
  };

  console.log('Generating scenarios with', provider, model);
  try {
    const { cases, usage } =
      provider === 'openai' ? await fromApi(prompt, model) : fromCli(prompt, model);
    const record = {
      ...meta,
      ms: Date.now() - start,
      usage,
      proposed: cases.length,
      approved: false,
      cases,
    };
    writeFileSync(path, JSON.stringify(record, null, 2));
    console.log(path, model, version, cases.length);
    return record;
  } catch (e) {
    const record = { ...meta, ms: Date.now() - start, error: errorMessage(e) };
    writeFileSync(path.replace('.draft', '.result'), JSON.stringify(record, null, 2));
    console.error(record);
    return record;
  }
}
