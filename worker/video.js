import bs58 from 'bs58';

const formats = new Map([
  ['0', 0], ['raw', 0], ['1', 1], ['proxy', 1],
  ['2', 2], ['base58', 2], ['3', 3], ['proxy-base58', 3],
]);
const sources = new Set(['full', 'jingjian', 'jin18']);
const maxBytes = 2 * 1024 * 1024;
const timeoutMs = 10_000;
const plain = 'text/plain; charset=utf-8';
const json = 'application/json; charset=utf-8';

export function buildVideoConfig(config, { source = 'full', prefix = '', via = null } = {}) {
  if (!sources.has(source)) throw new RangeError('Invalid video source');
  const sites = Object.entries(config.api_site)
    .filter(([, site]) => source === 'full' || !site._comment)
    .filter(([, site]) => source !== 'jin18' || !site.name.startsWith('🔞'))
    .map(([key, site]) => {
      const proxied = prefix && (via === null || via.has(key));
      return [key, proxied ? { ...site, api: prefix + encodeURIComponent(site.api) } : { ...site }];
    });
  return { ...config, api_site: Object.fromEntries(sites) };
}

function reply(request, body, status = 200, type = plain) {
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: {
      'Content-Type': type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...(status === 405 && { Allow: 'GET, HEAD' }),
    },
  });
}

function httpUrl(value) {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password || url.hash ? null : url;
  } catch {
    return null;
  }
}

function subscription(request, url, config, token) {
  const params = url.searchParams;
  const source = params.get('source') ?? 'full';
  const format = formats.get(params.get('format') ?? '0');
  if (!sources.has(source) || format === undefined) return reply(request, 'Invalid subscription options', 400);
  let prefix = '';
  if (format === 1 || format === 3) {
    prefix = params.get('prefix')?.trim();
    if (prefix && !httpUrl(prefix)) return reply(request, 'Invalid proxy prefix', 400);
    if (!prefix) {
      const auth = token ? `token=${encodeURIComponent(token)}&` : '';
      prefix = `${url.origin}/proxy?${auth}url=`;
    }
  }
  const via = params.get('mode') === 'smart'
    ? new Set(params.getAll('via').flatMap(list => list.split(',')).map(key => key.trim()).filter(Boolean))
    : null;
  const body = JSON.stringify(buildVideoConfig(config, { source, prefix, via }));
  return format >= 2
    ? reply(request, bs58.encode(new TextEncoder().encode(body)))
    : reply(request, body, 200, json);
}

// Clients may append /?ac=... directly to the encoded API, even after an existing ?id=...
// Split before decoding so escaped ampersands in search terms stay inside their value.
function targetUrl(url) {
  if (url.searchParams.getAll('url').length !== 1) return null;
  const field = url.search.slice(1).split('&').find(part => part.startsWith('url='));
  if (!field) return null;
  const raw = field.slice(4);
  let target;
  try {
    if (/^https?:\/\//i.test(raw)) {
      target = raw;
    } else {
      const split = raw.indexOf('?');
      target = split < 0 ? decodeURIComponent(raw)
        : decodeURIComponent(raw.slice(0, split).replace(/\/$/, '')) + raw.slice(split);
    }
  } catch {
    return null;
  }
  const second = target.indexOf('?', target.indexOf('?') + 1);
  if (second >= 0) {
    target = target.slice(0, second).replace(/\/$/, '') + '&' + target.slice(second + 1);
  }
  const upstream = httpUrl(target);
  if (!upstream) return null;
  upstream.searchParams.delete('token');
  for (const [name, value] of url.searchParams) {
    if (name !== 'url' && name !== 'token') upstream.searchParams.append(name, value);
  }
  return upstream;
}

function allowed(target, config) {
  return Object.values(config.api_site).some(site => {
    const api = httpUrl(site.api);
    return api && api.origin === target.origin && api.pathname === target.pathname;
  });
}

async function proxy(request, url, config) {
  const target = targetUrl(url);
  if (!target) return reply(request, 'Invalid API URL', 400);
  if (!allowed(target, config)) return reply(request, 'Unknown API endpoint', 403);

  const controller = new AbortController();
  let reader;
  const timer = setTimeout(() => {
    controller.abort();
    reader?.cancel().catch(() => {});
  }, timeoutMs);
  try {
    const response = await fetch(target.href, {
      method: request.method,
      headers: { Accept: 'application/json, application/xml, text/plain' },
      credentials: 'omit',
      redirect: 'manual',
      signal: controller.signal,
    });
    const { status, headers, body } = response;
    if (status >= 300 && status < 400) return reply(request, 'API redirect refused', 502);
    if (status === 204 || status === 205) return reply(request, null, status);
    const type = headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type && !/^(application\/(json|xml)|text\/(json|xml|plain|html))$/.test(type)) {
      return reply(request, 'Unsupported API response', 502);
    }
    if (Number(headers.get('Content-Length')) > maxBytes) return reply(request, 'API response too large', 502);
    // Serve markup as inert text, even if the upstream PHP endpoint advertises HTML.
    const outputType = type?.endsWith('/json') ? json : plain;
    if (request.method === 'HEAD' || !body) return reply(request, null, status, outputType);
    reader = body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) return reply(request, 'API timeout', 504);
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        reader.cancel().catch(() => {});
        return reply(request, 'API response too large', 502);
      }
      chunks.push(value);
    }
    return reply(request, new Blob(chunks), status, outputType);
  } catch {
    return controller.signal.aborted
      ? reply(request, 'API timeout', 504)
      : reply(request, 'API unavailable', 502);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function video(request, env, ctx, config) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return reply(request, 'Method not allowed', 405);
  const token = env.ACCESS_TOKEN;
  if (token && request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] !== token
    && url.searchParams.get('token') !== token) return reply(request, 'Unauthorized', 401);
  if (url.pathname === '/proxy' || (url.pathname === '/' && url.searchParams.has('url'))) {
    return proxy(request, url, config);
  }
  if (url.pathname === '/tv' || url.pathname === '/video/index.json' ||
    (url.pathname === '/' && url.searchParams.has('format'))) {
    return subscription(request, url, config, token);
  }
  return reply(request, 'Not found', 404);
}
