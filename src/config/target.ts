export function target(name = 'local', base?: string, port = 4173) {
  if (!['local', 'qa', 'integration', 'staging', 'preview'].includes(name))
    throw Error('Use the dedicated read-only deployment check for production');
  const url = new URL(base ?? (name === 'local' ? 'http://127.0.0.1:' + port : ''));
  if (url.username || url.password || url.href !== url.origin + '/')
    throw Error('BASE_URL must be an origin');
  if (name === 'local') {
    if (
      url.protocol !== 'http:' ||
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      Number(url.port) !== port
    )
      throw Error('Local mode requires loopback BASE_URL matching PORT');
  } else if (
    url.protocol !== 'https:' ||
    process.env.QA_WRITE_ORIGIN !== url.origin ||
    (process.env.DEPLOYMENT_URL && new URL(process.env.DEPLOYMENT_URL).origin === url.origin)
  )
    throw Error('Set QA_WRITE_ORIGIN to the approved disposable HTTPS test origin');
  return url.origin;
}
