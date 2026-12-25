import { test, expect } from '../tests/fixtures.js';
import { api } from './api.js';
import type { Scenario } from './schema.js';
import { once } from 'node:events';
export function register(cases: Scenario[]) {
  cases.forEach(({ title, steps }, i) =>
    test(i + ' ' + title, { tag: '@api' }, async ({ request }) => {
      const server = api().listen(0, '127.0.0.1');
      try {
        await once(server, 'listening');
        const address = server.address();
        if (!address || typeof address === 'string') throw Error('No port');
        for (const [index, s] of steps.entries()) {
          const url = 'http://127.0.0.1:' + address.port + s.path;
          const options = { maxRedirects: 0, timeout: 1500 };
          const response =
            s.update === undefined
              ? await request.get(url, options)
              : await request.patch(url, { ...options, data: { status: s.update } });
          expect(response.status(), 'HTTP step ' + index).toBe(s.code);
          if (s.body) {
            const value = await response.json();
            // Seed one deterministic fault in the isolated observation only.
            switch (process.env.LAB_FAULT) {
              case 'wrong-count':
                if (typeof value.total === 'number') value.total++;
                break;
              case 'wrong-price':
                if (typeof value.price === 'number') value.price++;
                break;
              case 'stale-status':
                if (
                  s.update === undefined &&
                  steps.slice(0, index).some((t) => t.path === s.path + '/status' && t.code === 200)
                )
                  value.status = 'stale';
                break;
            }
            expect(value, 'BODY step ' + index).toMatchObject(s.body);
          }
        }
      } finally {
        server.closeAllConnections();
        server.close();
      }
    }),
  );
}
