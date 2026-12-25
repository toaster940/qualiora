import 'dotenv/config';
import { redact } from '../reporters/quality.js';
import OpenAI from 'openai';
import { apiErrorMessage } from './api-error.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { skill, skillIds } from './skills.js';
import { save } from './store.js';
import { importContract } from './contracts.js';
import { plan } from './coverage.js';
import { investigate, summary } from './failures.js';
import { explore, executeUI } from './explore.js';
import { repairs, applyRepairs } from './heal.js';
import { flakes } from './flakes.js';
import { traceReport } from './trace.js';
import { pipeline } from './pipeline.js';
const name = z.enum(skillIds).parse(process.argv[2]);
const input = z
  .object({
    draft: z.string().optional(),
    live: z.boolean().optional(),
    ai: z.boolean().optional(),
    mode: z.enum(['execute', 'apply']).optional(),
    id: z.string().optional(),
    reviewer: z.string().trim().min(1).max(80).optional(),

    requirements: z.unknown().optional(),
    suite: z.enum(['api', 'smoke', 'latest']).optional(),
    spec: z.string().max(2000000).optional(),
    source: z.enum(['file', 'remote', 'local']).optional(),
  })
  .parse(process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')) : {});
async function run() {
  switch (name) {
    case 'contract':
      return importContract(input);
    case 'coverage':
      return plan(input);
    case 'failures':
      return investigate(summary(), input.ai);
    case 'explore':
      if (input.mode === 'execute') {
        await executeUI(input.id, input.reviewer);
        return;
      }
      return explore();
    case 'heal':
      return input.mode === 'apply' ? applyRepairs(input.id, input.reviewer) : repairs();
    case 'flakes':
      return flakes();
    case 'trace':
      return traceReport(input.requirements);
    case 'pipeline':
      return pipeline(input);
    default:
      throw Error('Unknown workflow');
  }
}
console.log(skill(name).title);
try {
  const result = await run();
  if (result) save(name, result);
  if (result) console.log('Report saved to artifacts/agents/' + name + '.json');
} catch (e) {
  const message =
    e instanceof OpenAI.APIError
      ? apiErrorMessage(e)
      : e instanceof z.ZodError
        ? 'Invalid workflow data. Check ' + e.issues[0]?.path.join('.')
        : e instanceof Error
          ? e.message
          : 'Workflow failed';
  console.error(redact(message).slice(0, 400));
  process.exitCode = 1;
}
