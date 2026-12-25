import type { Pool } from 'pg';
import express from 'express';
import { z } from 'zod';
const status = z.enum(['active', 'pending', 'delisted']);
const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative());
const query = z
  .strictObject({
    minPrice: integer.optional(),
    maxPrice: integer.optional(),
    bedrooms: integer.optional(),
    city: z.string().min(1).optional(),
    status: status.optional(),
    sort: z.enum(['asc', 'desc']).optional(),
    page: integer.pipe(z.number().positive()).optional(),
    limit: integer.pipe(z.number().min(1).max(20)).optional(),
  })
  .refine((q) => (q.minPrice ?? 0) <= (q.maxPrice ?? Infinity));
export function api(db?: Pool) {
  const app = express();
  app.use(express.json());
  const seed = () =>
    Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      price: i * 100000,
      bedrooms: i % 5,
      city: i % 2 ? 'Vale' : 'Bay',
      status: status.parse(i % 5 === 4 ? 'delisted' : i % 5 === 3 ? 'pending' : 'active'),
    }));
  const stores = new Map<string, ReturnType<typeof seed>>();
  app.use('/v1/listings', async (req, res) => {
    const key = req.get('x-test-namespace') ?? 'default';
    let rows: ReturnType<typeof seed>;
    if (db) {
      await db.query(
        'INSERT INTO listings SELECT $1, s.* FROM listing_seed s ORDER BY id ON CONFLICT DO NOTHING',
        [key],
      );
      rows = (
        await db.query(
          'SELECT id,price,bedrooms,city,status FROM listings WHERE namespace=$1 ORDER BY id',
          [key],
        )
      ).rows;
    } else {
      if (!stores.has(key)) stores.set(key, seed());
      rows = stores.get(key)!;
    }
    const bad = () => res.status(400).json({ error: 'invalid' });
    if (req.method === 'GET' && req.path === '/') {
      const parsed = query.safeParse(req.query);
      if (!parsed.success) return bad();
      const {
        minPrice = 0,
        maxPrice = Infinity,
        bedrooms,
        city,
        status,
        sort = 'asc',
        page = 1,
        limit = 20,
      } = parsed.data;
      const matches = rows.filter(
        (r) =>
          (status ? r.status === status : r.status !== 'delisted') &&
          (city === undefined || city === r.city) &&
          (bedrooms === undefined || bedrooms === r.bedrooms) &&
          r.price >= minPrice &&
          r.price <= maxPrice,
      );
      if (sort === 'desc') matches.reverse();
      return res.json({
        total: matches.length,
        items: matches.slice((page - 1) * limit, page * limit),
      });
    }
    const id = req.path.match(/^\/(\d+)(\/status)?$/);
    if (!id || req.method !== (id[2] ? 'PATCH' : 'GET')) return res.sendStatus(404);
    const row = rows.find((r) => r.id === Number(id[1]));
    if (!row) return res.status(404).json({ error: 'missing' });
    if (id[2]) {
      const body = z.strictObject({ status }).safeParse(req.body);
      if (!body.success) return bad();
      if (db)
        await db.query('UPDATE listings SET status=$1 WHERE namespace=$2 AND id=$3', [
          body.data.status,
          key,
          row.id,
        ]);
      row.status = body.data.status;
    }
    return res.json(row);
  });
  return app;
}
