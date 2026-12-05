export function phoneOrigin(value) {
  if (!value)
    throw new Error(
      'Set RESQ_PHONE_ORIGIN to your chosen HTTPS address first. No services were started.',
    );
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('The phone address must be a valid HTTPS origin.');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.hostname.includes('*') ||
    url.hostname.startsWith('.')
  )
    throw new Error(
      'Use one exact HTTPS origin without credentials, paths, query strings or wildcards.',
    );
  return url.origin;
}
