import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile, readdir, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generationSettings } from '../../lab/generation.js';
import { controls } from '../../lab/controls.js';

test('provider selection respects explicit mode and existing model override', () => {
  assert.equal(generationSettings({}).provider, 'codex');
  assert.equal(generationSettings({ OPENAI_API_KEY: 'dummy' }).provider, 'openai');
  assert.equal(
    generationSettings({ OPENAI_API_KEY: 'dummy', SCENARIO_PROVIDER: 'codex' }).provider,
    'codex',
  );
  assert.equal(
    generationSettings({ OPENAI_API_KEY: 'dummy', MODEL: 'override', OPENAI_MODEL: 'default' })
      .model,
    'override',
  );
});

test('scenario entry point loads .env, uses the API without Codex, and keeps errors private', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'scenario-test-'));
  const secret = 'private-fake-token';
  const requests: { auth?: string; model: string; store: boolean }[] = [];
  const server = createServer(async (req, res) => {
    let data = '';
    for await (const chunk of req) data += chunk;
    const { model, store } = JSON.parse(data);
    requests.push({ auth: req.headers.authorization, model, store });
    res.setHeader('content-type', 'application/json');
    if (requests.length > 1) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { message: 'invalid ' + secret } }));
      return;
    }
    res.end(
      JSON.stringify({
        object: 'response',
        id: 'resp_test',
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: JSON.stringify({ cases: controls }) }],
          },
        ],
        usage: { input_tokens: 40, output_tokens: 20 },
      }),
    );
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    await cp('lab/prompts', join(cwd, 'lab/prompts'), { recursive: true });
    await cp('lab/openapi.json', join(cwd, 'lab/openapi.json'));
    const run = () =>
      promisify(execFile)(
        process.execPath,
        [resolve('node_modules/tsx/dist/cli.mjs'), resolve('lab/draft.ts')],
        {
          cwd,
          env: {
            PATH: process.env.PATH,
            CODEX_BIN: join(cwd, 'missing-cli'),
            OPENAI_BASE_URL: 'http://127.0.0.1:' + addr.port + '/v1',
          },
          timeout: 15000,
        },
      );
    await writeFile(
      join(cwd, '.env'),
      'OPENAI_API_KEY=' + secret + '\nOPENAI_MODEL=fixture-model\n',
    );
    await run();
    const dir = join(cwd, 'artifacts/lab');
    const draft = JSON.parse(await readFile(join(dir, (await readdir(dir))[0]!), 'utf8'));
    assert.equal(draft.approved, false);
    assert.equal(draft.provider, 'openai');
    assert.deepEqual(draft.cases, controls);
    assert.equal(draft.usage.input_tokens, 40);
    assert.deepEqual(requests, [
      { auth: 'Bearer ' + secret, model: 'fixture-model', store: false },
    ]);
    await assert.rejects(
      run(),
      (e: Error) => e.message.includes('OpenAI 401') && !e.message.includes(secret),
    );
    await writeFile(join(cwd, '.env'), 'SCENARIO_PROVIDER=codex\n');
    await assert.rejects(run(), /Codex CLI unavailable/);
    assert.equal(requests.length, 2);
    for (const name of await readdir(dir))
      assert.ok(!(await readFile(join(dir, name), 'utf8')).includes(secret));
  } finally {
    server.close();
    await rm(cwd, { recursive: true, force: true });
  }
});

test('429 diagnostics distinguish API credit limits from throttling without exposing server messages', async () => {
  const { default: OpenAI } = await import('openai');
  const { apiErrorMessage } = await import('../../src/agent/api-error.js');
  const describe = (code: string) =>
    apiErrorMessage(
      new OpenAI.APIError(429, { code }, 'private key value', new Headers({ 'retry-after': '12' })),
    );
  assert.match(describe('insufficient_quota'), /credit balance/);
  assert.match(describe('organization_spend_limit_exceeded'), /spending limits/);
  assert.match(describe('rate_limit_exceeded'), /Wait 12 seconds/);
  assert.doesNotMatch(describe('unknown'), /private|unknown/);
});
