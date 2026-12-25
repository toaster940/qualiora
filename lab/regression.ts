import { readdirSync, readFileSync } from 'node:fs';
import { promote } from './review.js';
import { measure } from './measure.js';
const files = readdirSync('lab/approved').filter((name) => name.endsWith('.json'));
if (!files.length) console.log('No reviewed suites promoted. Control results are separate.');
for (const name of files) {
  const record = promote(JSON.parse(readFileSync('lab/approved/' + name, 'utf8')));
  console.log('Reviewed by', record.reviewer, name);
  await measure(record, true);
}
