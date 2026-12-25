import 'dotenv/config';
import { existsSync } from 'node:fs';
import { z } from 'zod';

export function generationSettings(env: NodeJS.ProcessEnv = process.env) {
  const mode = z.enum(['auto', 'openai', 'codex']).parse(env.SCENARIO_PROVIDER || 'auto');
  const hasKey = Boolean(env.OPENAI_API_KEY?.trim());
  const provider = mode === 'auto' ? (hasKey ? 'openai' : 'codex') : mode;
  const model =
    env.MODEL?.trim() || (provider === 'openai' && env.OPENAI_MODEL?.trim()) || 'gpt-6.1-sol';
  return { provider, model, hasKey } as const;
}

export function codexExecutable() {
  if (process.env.CODEX_BIN?.trim()) return process.env.CODEX_BIN.trim();
  const bundled =
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
  return process.platform === 'darwin' && existsSync(bundled) ? bundled : 'codex';
}
