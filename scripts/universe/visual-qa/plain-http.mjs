/**
 * Lets WebKit load the site from a plain local address.
 *
 * The gateway sends `upgrade-insecure-requests`. Chromium and Firefox leave
 * 127.0.0.1 alone, WebKit does not: it asked for every script and style over
 * https, got none, and the phone check measured empty pages and passed.
 *
 * Only that one directive goes, only on documents, only in the test. The rest
 * of the policy still applies, and visitors still get all of it.
 */
export function withoutHttpsUpgrade(policy) {
  return policy.split(';').filter((part) => part.trim().toLowerCase() !== 'upgrade-insecure-requests').join(';');
}

export async function allowPlainHttp(context, base) {
  const { origin, protocol } = new URL(base);
  if (protocol !== 'http:') return;
  await context.route((url) => url.origin === origin, async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    const headers = response.headers();
    if (headers['content-security-policy']) {
      headers['content-security-policy'] = withoutHttpsUpgrade(headers['content-security-policy']);
    }
    return route.fulfill({ response, headers });
  });
}
