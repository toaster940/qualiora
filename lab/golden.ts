import type { Scenario } from './schema.js';
type Task = {
  endpoint: string;
  requirement: string;
  category: Scenario['category'];
  expected: string;
  critical: string;
  matches: (s: Scenario) => boolean;
};
const list = '/v1/listings';
const detail = list + '/{id}';
const query = (path: string) => new URL(path, 'http://localhost').searchParams;
export const tasks: Task[] = [
  {
    endpoint: list,
    requirement: 'Inclusive price cap',
    category: 'boundary',
    expected: 'Retain equal prices and exclude higher ones',
    critical: 'Exact total or include the capped price',
    matches: (s) =>
      s.steps.some((t) => {
        const max = query(t.path).get('maxPrice');
        return (
          t.code === 200 &&
          max !== null &&
          Number(max) < 1800000 &&
          (t.body?.total !== undefined || !!t.body?.items?.some((r) => r.price === Number(max)))
        );
      }),
  },
  {
    endpoint: list,
    requirement: 'Bedroom filter',
    category: 'positive',
    expected: 'Exact bedroom count',
    critical: 'Filtered total or bedroom values',
    matches: (s) =>
      s.steps.some(
        (t) =>
          t.code === 200 &&
          query(t.path).has('bedrooms') &&
          (t.body?.total !== undefined || !!t.body?.items?.some((r) => r.bedrooms !== undefined)),
      ),
  },
  {
    endpoint: list,
    requirement: 'Default visibility',
    category: 'positive',
    expected: '16 public rows',
    critical: 'Total 16 without filters',
    matches: (s) =>
      s.steps.some(
        (t) =>
          t.path.startsWith(list) &&
          [...query(t.path).keys()].every((k) => ['page', 'limit', 'sort'].includes(k)) &&
          t.body?.total === 16,
      ),
  },
  {
    endpoint: list,
    requirement: 'Explicit order',
    category: 'positive',
    expected: 'Requested numeric direction',
    critical: 'First ID or price',
    matches: (s) =>
      s.steps.some(
        (t) =>
          query(t.path).has('sort') &&
          (t.body?.items?.[0]?.id !== undefined || t.body?.items?.[0]?.price !== undefined),
      ),
  },
  {
    endpoint: detail,
    requirement: 'Typed price',
    category: 'positive',
    expected: 'Numeric detail price',
    critical: 'Exact number',
    matches: (s) => s.steps.some((t) => /\/\d+$/.test(t.path) && typeof t.body?.price === 'number'),
  },
  {
    endpoint: detail,
    requirement: 'Missing listing',
    category: 'negative',
    expected: 'Unknown ID rejected',
    critical: '404 on GET',
    matches: (s) => s.steps.some((t) => /\/\d+$/.test(t.path) && t.code === 404),
  },
  {
    endpoint: detail + '/status',
    requirement: 'Persistence',
    category: 'integration',
    expected: 'Read back changed status',
    critical: 'Successful PATCH followed by matching GET',
    matches: (s) =>
      s.steps.some(
        (t, i) =>
          t.update !== undefined &&
          t.code === 200 &&
          s.steps
            .slice(i + 1)
            .some((u) => u.path + '/status' === t.path && u.body?.status === t.update),
      ),
  },
  {
    endpoint: list,
    requirement: 'Page size validation',
    category: 'negative',
    expected: 'Reject out-of-range limit',
    critical: '400',
    matches: (s) => s.steps.some((t) => query(t.path).has('limit') && t.code === 400),
  },
];
export function coverage(cases: Scenario[]) {
  return tasks
    .filter((t) => cases.some((s) => s.category === t.category && t.matches(s)))
    .map((t) => t.requirement);
}

import { readFileSync } from 'node:fs';
const contract = JSON.parse(readFileSync(new URL('./openapi.json', import.meta.url), 'utf8'));
const parameters: { name: string; in: string }[] = contract.paths[list].get.parameters;
export function missingParams(cases: Scenario[]) {
  const used = new Set<string>();
  for (const { steps } of cases)
    for (const step of steps) {
      const url = new URL(step.path, 'http://localhost');
      if (
        url.pathname !== list ||
        step.code !== 200 ||
        (step.body?.total === undefined && !step.body?.items)
      )
        continue;
      for (const name of url.searchParams.keys()) used.add(name);
    }
  return parameters.filter((p) => p.in === 'query' && !used.has(p.name)).map((p) => p.name);
}
