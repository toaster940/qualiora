import { api } from './api.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
const server = api().listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const address = server.address();
  if (!address || typeof address === 'string') throw Error();
  const call = async (path = '', status?: string, code = 200) => {
    const result = await fetch(
      'http://127.0.0.1:' + address.port + '/v1/listings' + path,
      status
        ? {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ status }),
          }
        : {},
    );
    assert.equal(result.status, code);
    return result.json();
  };
  assert.equal((await call()).total, 16);
  assert.equal((await call('?city=Bay&bedrooms=2&minPrice=200000&maxPrice=200000')).total, 1);
  assert.equal((await call('?sort=desc&page=2&limit=1')).items[0].id, 18);
  assert.equal((await call('?status=delisted')).total, 4);
  await call('?limit=0', undefined, 400);
  await call('/99', undefined, 404);
  await call('/1/status', 'bad', 400);
  await call('/1/status', 'pending');
  assert.equal((await call('/1')).status, 'pending');
  console.log('9 API requests passed');
} finally {
  server.close();
}

const { scenarios } = await import('./schema.js');
const { controls } = await import('./controls.js');
for (const path of [
  'https://example.invalid',
  '//example.invalid',
  '/v1/listings/../secret',
  '/v1/listings/1/status',
]) {
  assert.equal(
    scenarios.safeParse([{ ...controls[0], steps: [{ path, code: 200 }] }]).success,
    false,
  );
}
console.log('Rejected four unsafe or malformed requests');
const { missingParams } = await import('./golden.js');
assert.deepEqual(missingParams(controls), []);
assert.deepEqual(missingParams(controls.slice(1)), ['minPrice', 'city']);
assert.ok(
  missingParams([
    { ...controls[0]!, steps: [{ path: '/v1/listings?city=Bay', code: 200 }] },
  ]).includes('city'),
);
