import { type Check, explore, uiDraft, reviewed } from './explore.js';
import { latest, save, digest } from './store.js';
type Draft = ReturnType<typeof uiDraft>;
type Results = { id: string; date: string; tests: { status: string; id: string }[] };
function near(a: string, b: string) {
  const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const x = tokens(a),
    y = tokens(b);
  const same = [...x].filter((t) => y.has(t)).length;
  return (
    (same >= 2 && same / Math.max(x.size, y.size) >= 0.66) || a.toLowerCase() === b.toLowerCase()
  );
}
export function propose(original: Check[], failed: string[], visible: Check[]) {
  return original
    .flatMap((before, index) => {
      if (!failed.includes(digest(before)) || visible.some((c) => digest(c) === digest(before)))
        return [];
      const matches = visible.filter(
        (c) =>
          c.route === before.route &&
          c.role === before.role &&
          near(before.name, c.name) &&
          !original.some((o) => digest(o) === digest(c)),
      );
      return matches.length === 1 ? [{ index, before, after: matches[0]! }] : [];
    })
    .filter((p, _, all) => all.filter((q) => digest(q.after) === digest(p.after)).length === 1);
}
export async function repairs() {
  const draft = latest<Draft>('explore'),
    results = latest<Results>('ui-results');
  if (!draft || !results || draft.id !== results.id)
    return { message: 'Run the reviewed UI checks first.', changes: [] };
  const failed = results.tests.filter((t) => t.status === 'failed').map((t) => t.id);
  const changes = failed.length ? propose(draft.tests, failed, (await explore()).tests) : [];
  console.log(changes.length, 'proposals for', failed.length, 'failed locators');
  return {
    source: draft.id,
    date: results.date,
    id: digest([draft.id, results.date, changes]),
    changes,
    unresolved: failed.length - changes.length,
  };
}
export async function applyRepairs(id?: string, reviewer?: string) {
  const plan = await repairs();
  if (
    !plan.changes.length ||
    !plan.id ||
    plan.id !== id ||
    latest<{ id: string }>('heal')?.id !== id
  )
    throw Error('No current matching proposals. Scan again.');
  const original = reviewed(plan.source, reviewer);
  const tests = [...original.tests];
  for (const { index, after } of plan.changes) tests[index] = after;
  const updated = uiDraft(tests);
  save('backup-' + original.id, original);
  save('explore', updated);
  return { ...plan, reviewer, appliedToDraft: updated.id, changes: [], applied: plan.changes };
}
