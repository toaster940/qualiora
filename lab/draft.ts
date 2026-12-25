import { draft } from './provider.js';
const version = Number(process.env.PROMPT ?? 3);
if (![1, 2, 3].includes(version)) throw Error('Use PROMPT=1, 2 or 3');
if ('error' in (await draft(version))) process.exitCode = 1;
