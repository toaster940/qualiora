import type { Scenario } from './schema.js';
const base = '/v1/listings';
export const controls: Scenario[] = [
  {
    title: 'City and lower price boundary',
    category: 'boundary',
    steps: [
      {
        path: base + '?city=Vale&minPrice=1500000',
        code: 200,
        body: { total: 2, items: [{ id: 16 }, { id: 18 }] },
      },
    ],
  },
  {
    title: 'Second page of delisted listings',
    category: 'positive',
    steps: [
      {
        path: base + '?status=delisted&page=2&limit=1',
        code: 200,
        body: { total: 4, items: [{ id: 10 }] },
      },
    ],
  },
  {
    title: 'Inclusive cap',
    category: 'boundary',
    steps: [
      {
        path: base + '?maxPrice=100000',
        code: 200,
        body: { total: 2, items: [{ id: 1 }, { id: 2 }] },
      },
    ],
  },
  {
    title: 'Studios',
    category: 'positive',
    steps: [{ path: base + '?bedrooms=0', code: 200, body: { total: 4 } }],
  },
  {
    title: 'Visible descending',
    category: 'positive',
    steps: [
      { path: base + '?sort=desc&limit=1', code: 200, body: { total: 16, items: [{ id: 19 }] } },
    ],
  },
  {
    title: 'Price',
    category: 'positive',
    steps: [{ path: base + '/1', code: 200, body: { price: 0 } }],
  },
  { title: 'Missing', category: 'negative', steps: [{ path: base + '/99', code: 404 }] },
  {
    title: 'Persist',
    category: 'integration',
    steps: [
      { path: base + '/1/status', update: 'pending', code: 200 },
      { path: base + '/1', code: 200, body: { status: 'pending' } },
    ],
  },
];
