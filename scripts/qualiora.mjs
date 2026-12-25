#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import console from 'node:console';
import { URL, fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));
const [command, ...args] = process.argv.slice(2);
const shortcuts = new Map(
  Object.entries({
    orbit: ['dashboard'],
    api: ['test:api'],
    ui: ['test:ui'],
    bdd: ['test:bdd'],
    smoke: ['test:smoke'],
    init: ['setup'],
    generate: ['agent:scenarios'],
    review: ['agent:review'],
    execute: ['agent:execute'],
    analyse: ['agent:workflow', 'failures'],
    analyze: ['agent:workflow', 'failures'],
    ...Object.fromEntries(
      ['pipeline', 'coverage', 'contract', 'explore', 'heal', 'traceability', 'flakes'].map(
        (id) => [id, ['agent:workflow', id === 'traceability' ? 'trace' : id]],
      ),
    ),
  }),
);
if (!command || ['help', '-h', '--help'].includes(command)) {
  console.log(`Qualiora ${pkg.version} · Quality engineering
Usage   qualiora <command> [arguments]

  init                         Install dependencies and browsers
  orbit                        Start the Orbit dashboard
  test [Playwright arguments]  Run tests
  api | ui | smoke | bdd       Run a focused suite
  docker <action>              status, build, api, smoke, ui, regression, bdd, booking
  generate | review | execute  Draft, review and execute listing scenarios
  pipeline | coverage          Run local workflows with optional JSON settings
  contract | explore | heal    Analyse contracts and draft or repair UI checks
  analyse | flakes | traceability
  report | check               Open Playwright reports or run the quality gate

Existing npm script names are also supported. Use npm run to list them.`);
} else if (['version', '--version', '-v'].includes(command)) console.log('Qualiora ' + pkg.version);
else {
  const [script, ...prefix] = shortcuts.get(command) ?? [command];
  if (!Object.hasOwn(pkg.scripts, script) || script === 'qualiora') {
    console.error('Unknown Qualiora command. Run qualiora --help.');
    process.exitCode = 2;
  } else {
    const npmCli =
      process.env.npm_execpath ||
      resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
    const commandArgs = ['run', script, '--', ...prefix, ...args];
    const child = existsSync(npmCli)
      ? spawn(process.execPath, [npmCli, ...commandArgs], { cwd, stdio: 'inherit' })
      : spawn('npm', commandArgs, { cwd, stdio: 'inherit' });
    child.on('error', (e) => {
      console.error('Qualiora could not launch npm.', e.message);
      process.exitCode = 1;
    });
    child.on('exit', (code) => {
      process.exitCode = code ?? 1;
    });
  }
}
