import { parse } from 'yaml';
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { digest, latest, save } from './store.js';
import { knowledge } from './skills.js';
const object = z.record(z.string(), z.unknown());
const document = z
  .object({
    openapi: z
      .string()
      .regex(/^3\.\d+\.\d+/)
      .optional(),
    swagger: z.literal('2.0').optional(),
    info: z.object({ title: z.string().trim().min(1), version: z.string() }),
    paths: z.record(z.string().startsWith('/'), object),
  })
  .refine((d) => !!d.openapi || !!d.swagger);
type Operation = { id: string; inputs: string[]; responses: string[]; signature: string };
export function analyse(text: string, previous: Operation[] = []) {
  if (Buffer.byteLength(text) > 2_000_000) throw Error('Contract exceeds 2 MB');
  const raw = object.parse(parse(text, { maxAliasCount: 0, prettyErrors: false }));
  const doc = document.parse(raw);
  function local(ref: unknown) {
    const value = object.parse(ref);
    if (!value.$ref) return value;
    const path = z.string().startsWith('#/').parse(value.$ref);
    return object.parse(
      path
        .slice(2)
        .split('/')
        .reduce<unknown>((o, k) => {
          const key = k.replaceAll('~1', '/').replaceAll('~0', '~');
          if (!o || typeof o !== 'object' || !Object.hasOwn(o, key))
            throw Error('Unresolved local reference');
          return (o as Record<string, unknown>)[key];
        }, raw),
    );
  }
  const shared = digest([
    raw.components,
    raw.definitions,
    raw.parameters,
    raw.responses,
    raw.security,
  ]);
  const operations: Operation[] = [];
  for (const [path, entry] of Object.entries(doc.paths)) {
    const item = local(entry);
    for (const [verb, value] of Object.entries(item)) {
      if (!/^(get|put|post|delete|patch|head|options|trace)$/.test(verb)) continue;
      const op = object.parse(value);
      const responses = Object.keys(object.parse(op.responses)).filter((x) =>
        /^(default|[1-5][0-9X]{2})$/.test(x),
      );
      if (!responses.length) throw Error('Missing response codes');
      const inputs = new Map<string, boolean>();
      for (const params of [item.parameters, op.parameters]) {
        for (const p of z.array(object).parse(params ?? [])) {
          const param = local(p);
          inputs.set(
            z.string().parse(param.in) + ' ' + z.string().parse(param.name),
            param.required === true,
          );
        }
      }
      if (op.requestBody) inputs.set('body', local(op.requestBody).required === true);
      operations.push({
        id: verb.toUpperCase() + ' ' + path,
        inputs: [...inputs].map(([key, required]) => key + (required ? ' *' : '')),
        responses,
        signature: digest([op, item.parameters, shared]),
      });
    }
  }
  if (!operations.length) throw Error('No operations found');
  const plan = operations.map((op) => {
    const old = previous.find((o) => o.id === op.id);
    const change = !old ? 'added' : old.signature === op.signature ? 'unchanged' : 'changed';
    return {
      operation: op.id,
      change,
      checks: [
        ...op.responses.map((code) => 'Verify response ' + code + ' and schema'),
        ...op.inputs
          .filter((i) => i.endsWith(' *'))
          .map((i) => 'Omit required ' + i.slice(0, -2) + ' and verify rejection'),
      ],
    };
  });
  return {
    title: doc.info.title,
    version: doc.info.version,
    contractId: digest(raw),
    operations,
    plan,
    removed: previous.filter((o) => !operations.some((n) => n.id === o.id)).map((o) => o.id),
  };
}
export async function importContract(input: { spec?: string; source?: string }) {
  let text = input.spec;
  if (input.source === 'remote') {
    const url = new URL(process.env.ORBIT_SPEC_URL || '');
    if (url.protocol !== 'https:' || url.username || url.password)
      throw Error('Configure a trusted HTTPS ORBIT_SPEC_URL');
    const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!r.ok || !r.body) throw Error('Contract download failed');
    const reader = r.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.length) > 2_000_000) {
        await reader.cancel();
        throw Error('Contract exceeds 2 MB');
      }
      chunks.push(value);
    }
    text = Buffer.concat(chunks).toString();
  }
  if (input.source === 'file' && !text) throw Error('Select a contract file');
  text ??= readFileSync(knowledge.swagger, 'utf8');
  if (Buffer.byteLength(text) > 2_000_000) throw Error('Contract exceeds 2 MB');
  const title = document.parse(parse(text, { maxAliasCount: 0, prettyErrors: false })).info.title;
  const key = 'service-' + digest(title);
  const report = analyse(text, latest<{ operations: Operation[] }>(key)?.operations);
  save(key, report);
  console.log(title, report.operations.length, 'operations', report.removed.length, 'removed');
  return report;
}
