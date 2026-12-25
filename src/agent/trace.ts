import { z } from 'zod';
import { writeFileSync, mkdirSync } from 'node:fs';
import { knowledge } from './skills.js';
import { digest, readJson, root } from './store.js';
import { diagnose, summary, unexpected, type Summary } from './failures.js';
export const requirements = z
  .array(
    z.strictObject({
      id: z.string().trim().min(1).max(80),
      title: z.string().trim().min(1).max(300),
      owner: z.string().trim().min(1).max(100),
    }),
  )
  .min(1)
  .max(1000)
  .refine(
    (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
    'Duplicate requirement IDs',
  );
export function trace(data: Summary, catalog: unknown, repo?: string) {
  const rows = requirements.parse(catalog);
  const matrix = rows.map((r) => {
    const tests = data.tests.filter((t) => t.requirement === r.id);
    const executed = tests.filter((t) => t.status !== 'skipped');
    const status = tests.some(unexpected)
      ? 'failed'
      : !executed.length
        ? 'unverified'
        : tests.length !== executed.length
          ? 'partial'
          : tests.some((t) => t.outcome === 'flaky')
            ? 'flaky'
            : 'passed';
    return {
      ...r,
      status,
      tests: tests.map(({ id, title, project, status, outcome, issue }) => ({
        id,
        title,
        project,
        status,
        outcome,
        issue,
      })),
    };
  });
  const unknown = [
    ...new Set(
      data.tests.flatMap((t) =>
        t.requirement && !rows.some((r) => r.id === t.requirement) ? [t.requirement] : [],
      ),
    ),
  ];
  const seen = new Set<string>();
  const defects = diagnose(data).flatMap((f) => {
    const key = digest([f.project, f.id ?? f.title, f.requirement]);
    if (seen.has(key)) return [];
    seen.add(key);
    const test = data.tests.find(
      (t) => t.project === f.project && (f.id ? t.id === f.id : t.title === f.title),
    );
    const title = '[' + (f.requirement || f.project) + '] ' + f.title;
    const description = [
      f.category,
      f.next,
      'Project · ' + f.project,
      'Source · ' + (f.file ?? 'test summary'),
      f.evidence,
      ...(f.attachments ?? []),
    ].join('\n');
    const github =
      repo && /^[\w.-]+\/[\w.-]+$/.test(repo) && !test?.issue
        ? 'https://github.com/' +
          repo +
          '/issues/new?' +
          new URLSearchParams({ title: title.slice(0, 200), body: description.slice(0, 1200) })
        : undefined;
    return [
      {
        key,
        title,
        description,
        owner: test?.owner ?? rows.find((r) => r.id === f.requirement)?.owner,
        requirement: f.requirement,
        existing: test?.issue,
        github,
      },
    ];
  });
  return {
    date: data.date,
    matrix,
    unknown,
    unmapped: data.tests.filter((t) => !t.requirement).length,
    defects,
  };
}
export function defectCsv(report: ReturnType<typeof trace>) {
  function cell(text: string) {
    const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return [
    ['Summary', 'Description', 'Issue Type', 'Labels'],
    ...report.defects
      .filter((d) => !d.existing)
      .map((d) => [d.title, d.description, 'Bug', d.requirement || 'unmapped']),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n');
}
export function traceReport(catalog?: unknown, data = summary()) {
  const report = trace(
    data,
    catalog ?? readJson(knowledge.requirements),
    process.env.ORBIT_GITHUB_REPO,
  );
  mkdirSync(root, { recursive: true });
  writeFileSync(root + '/defects.csv', defectCsv(report), { mode: 0o600 });
  for (const r of report.matrix) console.log(r.id, r.status, r.tests.length, 'linked tests');
  console.log(report.unmapped, 'unmapped tests', report.defects.length, 'defects for review');
  return report;
}
