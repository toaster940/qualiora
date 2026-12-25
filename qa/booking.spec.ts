import { Pool } from 'pg';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const listings = (process.env.QA_LISTINGS_URL ?? 'http://127.0.0.1:4317') + '/v1/listings/';
const db = process.env.QA_DATABASE_URL
  ? new Pool({ connectionString: process.env.QA_DATABASE_URL })
  : undefined;
test.afterAll(async () => {
  await db?.end();
});
async function verifyStored(headers: Record<string, string>, status: string) {
  if (!db) return;
  await test.step('PostgreSQL listing 2 is ' + status, async () => {
    const result = await db.query('SELECT price,status FROM listings WHERE namespace=$1 AND id=2', [
      headers['x-test-namespace'],
    ]);
    expect(result.rows).toEqual([{ price: 100000, status }]);
  });
}
test('PostgreSQL has 20 seeded listings and the expected price range', async () => {
  test.skip(!db, 'Requires QA_DATABASE_URL');
  const result = await db!.query(
    'SELECT count(*)::int AS count, min(price), max(price) FROM listing_seed',
  );
  expect(result.rows).toEqual([{ count: 20, min: 0, max: 1900000 }]);
});
const isolated = () => ({ 'x-test-namespace': randomUUID() });
test('approval updates only this tenant and blocks sequential rebooking', async ({ request }) => {
  const headers = isolated();
  const data = { listingId: 2, token: 'approve' };
  const result = await request.post('/bookings', { headers, data });
  expect(result.status()).toBe(201);
  expect(await result.json()).toEqual({ listingId: 2, amount: 100000, status: 'pending' });
  expect(await (await request.get(listings + '2', { headers })).json()).toMatchObject({
    status: 'pending',
  });
  expect((await request.post('/bookings', { headers, data })).status()).toBe(409);
  const other = isolated();
  expect(await (await request.get(listings + '2', { headers: other })).json()).toMatchObject({
    status: 'active',
  });
  await verifyStored(headers, 'pending');
  await verifyStored(other, 'active');
});
for (const [token, code, error] of [
  ['decline', 402, 'declined'],
  ['offline', 502, 'gateway unavailable'],
] as const) {
  test(token + ' leaves listing active', async ({ request }) => {
    const headers = isolated();
    const result = await request.post('/bookings', { headers, data: { listingId: 2, token } });
    expect(result.status()).toBe(code);
    expect(await result.json()).toEqual({ error });
    await verifyStored(headers, 'active');
    expect(await (await request.get(listings + '2', { headers })).json()).toMatchObject({
      status: 'active',
    });
  });
}
test('unknown listing returns 404', async ({ request }) => {
  expect(
    (
      await request.post('/bookings', {
        headers: isolated(),
        data: { listingId: 999, token: 'approve' },
      })
    ).status(),
  ).toBe(404);
});

test('concurrent requests reserve a listing once', async ({ request }) => {
  const headers = isolated();
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      request.post('/bookings', { headers, data: { listingId: 2, token: 'approve' } }),
    ),
  );
  expect(results.map((r) => r.status()).sort()).toEqual([201, 409, 409, 409, 409]);
  await verifyStored(headers, 'pending');
});
test('replaying the same payment key returns the original receipt and rejects a different booking', async ({
  request,
}) => {
  const headers = { ...isolated(), 'idempotency-key': randomUUID() };
  const book = (listingId: number) =>
    request.post('/bookings', { headers, data: { listingId, token: 'approve' } });
  const first = await book(2);
  const retry = await book(2);
  expect(first.status()).toBe(201);
  expect(retry.status()).toBe(201);
  expect(await retry.json()).toEqual(await first.json());
  expect((await book(3)).status()).toBe(409);
  await verifyStored(headers, 'pending');
});
