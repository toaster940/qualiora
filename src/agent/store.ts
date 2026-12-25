import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { resolve } from 'node:path';
export const root = resolve('artifacts/agents');
export const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function save(name: string, data: unknown) {
  mkdirSync(root, { recursive: true });
  const temp = resolve(root, randomUUID());
  writeFileSync(temp, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
  renameSync(temp, resolve(root, name + '.json'));
}
export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function latest<T>(name: string) {
  const file = resolve(root, name + '.json');
  if (!existsSync(file)) return;
  try {
    return readJson<T>(file);
  } catch {
    console.warn('Unreadable workflow report', name);
    return;
  }
}
