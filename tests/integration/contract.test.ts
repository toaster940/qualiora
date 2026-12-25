import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { Ajv } from 'ajv';
import { api } from '../../lab/api.js';
const spec = JSON.parse(readFileSync('lab/openapi.json', 'utf8'));
test('listings v1 retains the query surface and fulfills booking consumer expectations', async () => {
  const server = api().listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const validator = new Ajv().addKeyword('components');
    const list = '/v1/listings';
    const params = spec.paths[list].get.parameters.map((p: { name: string }) => p.name);
    for (const name of [
      'minPrice',
      'maxPrice',
      'bedrooms',
      'city',
      'status',
      'sort',
      'page',
      'limit',
    ])
      assert.ok(params.includes(name), name);
    for (const [path, id, status, update] of [
      [list, 2, 200, null],
      [list + '/{id}', 2, 200, null],
      [list + '/{id}', 999, 404, null],
      [list + '/{id}/status', 2, 200, 'pending'],
      [list + '/{id}/status', 2, 400, 'invalid'],
    ] as const) {
      const method = update ? 'patch' : 'get';
      const op = spec.paths[path][method];
      const res: Response = await fetch(
        'http://127.0.0.1:' + address.port + path.replace('{id}', String(id)),
        {
          method: method.toUpperCase(),
          headers: { 'content-type': 'application/json' },
          body: update ? JSON.stringify({ status: update }) : undefined,
        },
      );
      assert.equal(res.status, status);
      const contract = op.responses[status];
      assert.ok(contract);
      const data = (await res.json()) as Record<string, unknown>;
      if (status !== 200) {
        assert.equal(typeof data.error, 'string');
        continue;
      }
      const validate = validator.compile({
        ...contract.content['application/json'].schema,
        components: spec.components,
      });
      assert.ok(validate(data), validator.errorsText(validate.errors));
      assert.equal(validate({}), false);
      if (path === list) assert.equal(data.total, 16);
      else
        assert.deepEqual(data, {
          id: 2,
          city: 'Vale',
          bedrooms: 1,
          price: 100000,
          status: update ?? 'active',
        });
    }
  } finally {
    server.close();
  }
});
