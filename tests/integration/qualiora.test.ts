import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { actions } from '../../src/console/catalog.js';
import { containerArgs, type Suite, suites } from '../../src/console/docker.js';
import { readFileSync } from 'node:fs';

test('Qualiora CLI exposes Orbit and Docker and rejects unknown commands', () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ['scripts/qualiora.mjs', ...args], { encoding: 'utf8' });
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  assert.equal(run('--version').stdout.trim(), 'Qualiora ' + version);
  assert.match(run('--help').stdout, /orbit[\s\S]+docker/);
  assert.equal(run('unknown').status, 2);
  assert.equal(run('qualiora').status, 2);
});
test('Docker actions are fixed, use isolated mounts and exclude external connectivity', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const action of actions.filter((a) => a.group === 'Docker'))
    assert.ok(Object.hasOwn(pkg.scripts, action.script));
  for (const name of Object.keys(suites) as Suite[]) {
    const action = actions.find((a) => a.id === 'docker:' + name);
    assert.deepEqual(action?.args, [name]);
    const args = containerArgs(name, 'sample', '/a directory/artifacts', '/events.ndjson');
    assert.equal(args[args.indexOf('--network') + 1], 'none');
    assert.ok(args.includes('--rm'));
    assert.ok(args.includes('/a directory/artifacts:/work/artifacts'));
    assert.ok(args.includes('QUALITY_EVENTS=/work/qualiora.ndjson'));
    assert.ok(!args.includes('--privileged'));
    assert.ok(!args.some((a) => a.includes('OPENAI_API_KEY') || a.includes('docker.sock')));
  }
  assert.throws(() => containerArgs('api;command' as Suite, 'sample', '/out'));
});
