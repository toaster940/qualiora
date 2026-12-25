import { readFileSync } from 'node:fs';
export const skillIds = [
  'scenarios',
  'contract',
  'coverage',
  'failures',
  'explore',
  'heal',
  'flakes',
  'trace',
  'pipeline',
] as const;
export type Skill = (typeof skillIds)[number];
const read = (file: string) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
export const knowledge = JSON.parse(read('knowledge/catalog.json')) as {
  prompts: string[];
  swagger: string;
  requirements: string;
  rules: string;
  history: string;
};
export function skill(id: Skill) {
  const path = 'agents/' + id + '/SKILL.md';
  const [heading, ...lines] = read(path).split('\n');
  return { id, path, title: heading!.replace(/^# /, ''), instructions: lines.join('\n').trim() };
}
export function listingsContext(version = 3) {
  if (!Number.isInteger(version) || version < 1 || version > knowledge.prompts.length)
    throw Error('Unknown prompt version');
  return [...knowledge.prompts.slice(0, version), knowledge.swagger].map(read);
}
