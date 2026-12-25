import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { scenarios } from './schema.js';
import { controls } from './controls.js';
import { tasks, coverage, missingParams } from './golden.js';
export const draftSchema = z.object({
  model: z.string().min(1),
  version: z.int().nonnegative(),
  proposed: z.int().positive(),
  cases: scenarios,
  approved: z.boolean(),
  reviewer: z.string().trim().min(1).optional(),
  reviewedAt: z.iso.datetime().optional(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
  ms: z.number().optional(),
  promptId: z.string().optional(),
});
export const contractId = () =>
  createHash('sha256').update(readFileSync('lab/openapi.json')).digest('hex');
export function promote(input: unknown) {
  const record = draftSchema
    .extend({
      approved: z.literal(true),
      reviewer: z.string().trim().min(1),
      reviewedAt: z.iso.datetime(),
      contractId: z.literal(contractId()),
    })
    .parse(input);
  const titles = new Set<string>();
  const categories = new Set<string>();
  for (const test of record.cases) {
    if (titles.has(test.title)) throw Error('Duplicate scenario ' + test.title);
    titles.add(test.title);
    categories.add(test.category);
    for (const [i, step] of test.steps.entries()) {
      if (step.code >= 400) continue;
      if (step.update !== undefined) {
        if (
          !test.steps
            .slice(i + 1)
            .some(
              (t) =>
                t.path + '/status' === step.path &&
                t.code === 200 &&
                t.body?.status === step.update,
            )
        )
          throw Error('Missing read-back assertion: ' + test.title);
      } else if (!step.body || !Object.keys(step.body).length)
        throw Error('Missing body assertion: ' + test.title);
    }
  }
  if (categories.size !== 4) throw Error('Include all four scenario categories');
  return record;
}
export function reviewPage(input: unknown) {
  const record = draftSchema.parse(input);
  const data = { ...record, approved: false, contractId: contractId() };
  return readFileSync('lab/review.html', 'utf8')
    .replace('REVIEW_CONTEXT', () =>
      JSON.stringify({
        covered: coverage(record.cases),
        missing: tasks
          .filter((t) => !coverage(record.cases).includes(t.requirement))
          .map((t) => t.requirement),
        parameters: missingParams(record.cases),
      }).replaceAll('<', '\\u003c'),
    )
    .replace('DRAFT_DATA', () => JSON.stringify(data).replaceAll('<', '\\u003c'));
}
export function createReview(file?: string) {
  const input = file
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {
        model: 'offline controls',
        version: 0,
        proposed: controls.length,
        approved: false,
        cases: controls,
      };
  mkdirSync('artifacts/lab', { recursive: true });
  writeFileSync('artifacts/lab/review.html', reviewPage(input));
  console.log('Open artifacts/lab/review.html. Review and download your approved JSON.');
}
