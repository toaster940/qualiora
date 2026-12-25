import 'dotenv/config';
const origin = new URL(process.env.DEPLOYMENT_URL ?? '');
if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/')
  throw Error('DEPLOYMENT_URL must be an HTTPS origin');
const response = await fetch(new URL('/api/health', origin), {
  redirect: 'error',
  signal: AbortSignal.timeout(10000),
});
if (!response.ok || (await response.json()).status !== 'ok')
  throw Error('Deployment health check failed');
console.log('Deployment healthy');
