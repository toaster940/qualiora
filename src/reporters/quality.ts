import { z } from 'zod';
export const quarantine = z.array(
  z.strictObject({
    id: z.string().trim().min(1),
    owner: z.string().trim().min(1),
    issue: z.string().trim().min(1),
    expires: z.iso
      .date()
      .refine((date) => date >= new Date().toISOString().slice(0, 10), 'Expired quarantine'),
  }),
);
export function redact(text: string) {
  return text
    .replace(
      /(bearer\s+|(?:password|api[_-]?key|session|token)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,
      '$1[redacted]',
    )
    .replace(/sk-[\w-]{12,}/g, '[redacted]');
}
export function metrics(tests: { outcome: string; critical: boolean; quarantined: boolean }[]) {
  const executed = tests.filter((t) => t.outcome !== 'skipped');
  const flaky = executed.filter((t) => t.outcome === 'flaky');
  const failures = executed.filter((t) => t.outcome === 'unexpected').length;
  const rate = (n: number) => (executed.length ? (100 * n) / executed.length : 0);
  return {
    executed: executed.length,
    skipped: tests.length - executed.length,
    failures,
    flaky: flaky.length,
    firstPass: rate(executed.length - flaky.length - failures),
    flakeRate: rate(flaky.length),
    blocked:
      !!failures ||
      tests.some((t) => t.critical && t.outcome === 'skipped') ||
      flaky.some((t) => t.critical) ||
      rate(flaky.filter((t) => !t.quarantined).length) >= 2,
  };
}
