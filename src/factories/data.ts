export function account(role: 'editor' | 'viewer' = 'editor') {
  const email = process.env[role.toUpperCase() + '_EMAIL'];
  const password = process.env[role.toUpperCase() + '_PASSWORD'];
  if (email && password) return { email, password };
  if (email || password || (process.env.TEST_ENV ?? 'local') !== 'local')
    throw Error('Supply both email and password for ' + role);
  return role === 'editor'
    ? { email: 'qa@example.com', password: 'Playwright123!' }
    : { email: 'viewer@example.com', password: 'DemoViewer!' };
}
export function taskFactory(seed: string) {
  let i = 0;
  return (overrides: Partial<{ title: string }> = {}) => ({
    title: 'Task ' + seed + '-' + ++i,
    ...overrides,
  });
}
