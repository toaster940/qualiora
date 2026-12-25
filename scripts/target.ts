import { spawnSync } from 'node:child_process';
const name = process.argv[2];
if (!name) throw Error('Specify test environment');
const result = spawnSync(
  process.execPath,
  [
    'node_modules/@playwright/test/cli.js',
    'test',
    ...(process.argv.length > 3 ? process.argv.slice(3) : ['--grep', '@smoke|@critical']),
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, TEST_ENV: name === 'integration-env' ? 'integration' : name },
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
