import express from 'express';
import { z } from 'zod';
const app = express();
const listings = process.env.QA_LISTINGS_URL ?? 'http://127.0.0.1:4317';
const gateway = process.env.QA_GATEWAY_URL ?? 'http://127.0.0.1:4318';
const input = z.strictObject({ listingId: z.int().positive(), token: z.string().min(1) });
app.use(express.json());
// This demo runs one booking process. A replicated service needs a shared reservation store.
const active = new Set<string>();
const receipts = new Map<string, { listingId: number; amount: number }>();

app.get('/health', (_, res) => res.sendStatus(200));
app.post('/bookings', async (req, res) => {
  const data = input.safeParse(req.body);
  const namespace = req.get('x-test-namespace');
  if (!data.success || !namespace || !/^[a-zA-Z0-9-]{1,80}$/.test(namespace))
    return res.sendStatus(400);
  const { listingId, token } = data.data;
  const key = namespace + ':' + listingId;
  const id = req.get('idempotency-key');
  if (id && !/^[a-zA-Z0-9-]{1,80}$/.test(id)) return res.sendStatus(400);
  const receiptKey = namespace + ':' + id;
  const previous = id && receipts.get(receiptKey);
  if (previous)
    return previous.listingId === listingId && token === 'approve'
      ? res.status(201).json({ ...previous, status: 'pending' })
      : res.sendStatus(409);
  const locks = [key, ...(id ? ['receipt:' + receiptKey] : [])];
  if (locks.some((k) => active.has(k))) return res.sendStatus(409);
  locks.forEach((k) => active.add(k));
  const url = listings + '/v1/listings/' + listingId;
  const headers = { 'x-test-namespace': namespace, 'content-type': 'application/json' };
  const signal = AbortSignal.timeout(3000);
  try {
    const listing = await fetch(url, { headers, signal });
    if (listing.status === 404) return res.sendStatus(404);
    if (!listing.ok) return res.sendStatus(502);
    const { status, price } = await listing.json();
    if (status !== 'active') return res.sendStatus(409);
    const charge = await fetch(gateway + '/charges', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({ token, amount: price }),
    });
    if (charge.status === 402) return res.status(402).json({ error: 'declined' });
    if (!charge.ok) return res.status(502).json({ error: 'gateway unavailable' });
    const receipt = await charge.json();
    if (!receipt.approved || receipt.amount !== price) return res.sendStatus(502);
    const update = await fetch(url + '/status', {
      method: 'PATCH',
      headers,
      signal,
      body: JSON.stringify({ status: 'pending' }),
    });
    if (!update.ok) return res.sendStatus(502);
    if (id) {
      receipts.set(receiptKey, { listingId, amount: receipt.amount });
      setTimeout(() => receipts.delete(receiptKey), 600000).unref();
    }
    return res.status(201).json({ listingId, amount: receipt.amount, status: 'pending' });
  } catch {
    return res.sendStatus(502);
  } finally {
    locks.forEach((k) => active.delete(k));
  }
});
app.listen(4319, process.env.QA_HOST ?? '127.0.0.1');
