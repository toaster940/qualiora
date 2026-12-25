import { test, expect } from '../fixtures.js';
import { account, taskFactory } from '../../src/factories/data.js';
test(
  'viewer can read shared tasks but cannot change them or reuse a revoked session',
  {
    tag: '@critical',
    annotation: [
      { type: 'owner', description: 'Identity' },
      { type: 'requirement', description: 'AUTH-01' },
    ],
  },
  async ({ api, namespace, playwright, baseURL }) => {
    const task = await api.create(taskFactory('roles')().title);
    const viewer = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { 'x-test-namespace': namespace },
    });
    try {
      await expect(await viewer.post('/api/login', { data: account('viewer') })).toBeOK();
      expect(await (await viewer.get('/api/tasks')).json()).toEqual([task]);
      expect((await viewer.delete('/api/tasks/' + task.id)).status()).toBe(403);
      expect((await viewer.delete('/api/namespace')).status()).toBe(403);
      const storageState = await viewer.storageState();
      await expect(await viewer.post('/api/logout')).toBeOK();
      const expired = await playwright.request.newContext({ baseURL, storageState });
      try {
        expect((await expired.get('/api/me')).status()).toBe(401);
      } finally {
        await expired.dispose();
      }
      expect(await api.list()).toEqual([task]);
    } finally {
      await viewer.dispose();
    }
  },
);
