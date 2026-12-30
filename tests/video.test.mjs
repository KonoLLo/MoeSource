import assert from 'node:assert/strict';
import test from 'node:test';
import bs58 from 'bs58';
import { buildVideoAssets } from '../scripts/build.mjs';
import { buildVideoConfig, video } from '../worker/video.js';

const origin = 'https://media.example';
const api = 'https://catalog.example/api/vod?id=46';
const config = {
  cache_time: 7200,
  api_site: {
    normal: { name: '样例', api, detail: 'https://catalog.example/detail', id: 46 },
    special: { name: '🔞示例', api: 'https://special.example/api/' },
    disabled: { name: '停用', api: 'https://disabled.example/api', _comment: true },
    enabled: { name: '可用', api: 'https://enabled.example/api', _comment: false },
  },
};
const proxy = '/proxy?url=' + encodeURIComponent(api);
const env = { ACCESS_TOKEN: 'sample+test&key' };
const headers = { Authorization: 'Bearer ' + env.ACCESS_TOKEN };
const run = (path, options = {}, bindings = {}) =>
  video(new Request(new URL(path, origin), options), bindings, {}, config);

test('static JSON and Base58 match the API for all three video tiers', async () => {
  const before = structuredClone(config);
  const files = buildVideoAssets(config);
  assert.deepEqual([...files.keys()].sort(), [
    'full.json', 'full.txt', 'lite.json', 'lite.txt', 'standard.json', 'standard.txt',
  ]);
  for (const [source, expected] of [
    ['full', ['normal', 'special', 'disabled', 'enabled']],
    ['lite', ['normal', 'special', 'enabled']],
    ['standard', ['normal', 'enabled']],
  ]) {
    const raw = files.get(source + '.json');
    const encoded = files.get(source + '.txt');
    assert.equal(raw, await (await run('/tv?source=' + source)).text());
    assert.equal(encoded, await (await run('/?format=2&source=' + source)).text());
    assert.equal(new TextDecoder().decode(bs58.decode(encoded)), raw);
    const result = JSON.parse(raw);
    assert.deepEqual(Object.keys(result.api_site), expected);
    assert.deepEqual(result, buildVideoConfig(config, { source }));
    assert.equal(result.cache_time, 7200);
    const proxied = await (await run('/tv?format=1&source=' + source, { headers }, env)).json();
    assert.deepEqual(Object.keys(proxied.api_site), expected);
  }
  assert.deepEqual(config, before);
});

test('retired files and invalid source names never fall through to the full list', async () => {
  for (const name of ['jin18', 'jingjian', 'index']) {
    for (const ext of ['json', 'txt']) {
      assert.equal((await run('/video/' + name + '.' + ext)).status, 404);
    }
  }
  for (const value of ['jin18', 'jingjian', 'index', 'invalid', '__proto__', '']) {
    assert.equal((await run('/tv?source=' + value)).status, 400);
    assert.equal((await run('/?format=0&source=' + value)).status, 400);
    assert.throws(() => buildVideoConfig(config, { source: value }), RangeError);
    assert.equal((await run('/tv?format=' + value)).status, 400);
  }
});

test('all numeric and named formats preserve site metadata and UTF-8', async () => {
  const before = structuredClone(config);
  for (const [id, name] of ['raw', 'proxy', 'base58', 'proxy-base58'].entries()) {
    const a = await run('/tv?format=' + name);
    const b = await run('/?format=' + id);
    const text = await a.text();
    assert.equal(text, await b.text());
    const result = JSON.parse(id >= 2 ? new TextDecoder().decode(bs58.decode(text)) : text);
    const expected = structuredClone(config);
    if (id % 2) {
      for (const site of Object.values(expected.api_site)) {
        site.api = origin + '/proxy?url=' + encodeURIComponent(site.api);
      }
    }
    assert.deepEqual(result, expected);
  }
  assert.deepEqual(config, before);
  assert.equal((await run('/tv', { method: 'HEAD' })).body, null);
});

test('smart mode only proxies via keys, including when the list is empty', async () => {
  for (const format of ['1', '3']) {
    for (const via of ['', '&via=', '&via=normal,enabled,unknown']) {
      const text = await (await run('/tv?mode=smart&format=' + format + via)).text();
      const { api_site } = JSON.parse(format === '3' ? new TextDecoder().decode(bs58.decode(text)) : text);
      assert.equal(api_site.special.api, config.api_site.special.api);
      assert.equal(api_site.normal.api, via.includes('normal') ? origin + proxy : api);
      assert.equal(api_site.enabled.api.startsWith(origin), via.includes('enabled'));
    }
  }
  assert.deepEqual(await (await run('/tv?mode=smart&via=normal')).json(), config);
});

test('auth protects both routes and only appears in local proxy links', async () => {
  for (const path of ['/tv', proxy]) {
    assert.equal((await run(path, {}, env)).status, 401);
    assert.equal((await run(path, { headers: { Authorization: env.ACCESS_TOKEN } }, env)).status, 401);
  }
  const res = await run('/tv?format=1', { headers }, env);
  assert.match(res.headers.get('Cache-Control'), /no-store/);
  const local = new URL((await res.json()).api_site.normal.api);
  assert.equal(local.searchParams.get('token'), env.ACCESS_TOKEN);
  assert.equal(local.searchParams.get('url'), api);

  const prefix = 'https://other.example/?endpoint=';
  const custom = await run('/tv?' + new URLSearchParams({ token: env.ACCESS_TOKEN, prefix, format: 1 }), {}, env);
  assert.equal((await custom.json()).api_site.normal.api, prefix + encodeURIComponent(api));
  for (const prefix of ['javascript:alert(1)', 'https://user:pass@other.example/']) {
    assert.equal((await run('/tv?format=1&prefix=' + encodeURIComponent(prefix))).status, 400);
  }
});

test('MoonTV query suffixes preserve the site id, search text and late parameters', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  const subscription = await (await run('/tv?format=1', { headers }, env)).json();
  const term = '测试 + & 电影';
  for (const base of [
    subscription.api_site.normal.api + '/?ac=videolist',
    proxy + '?ac=videolist',
    proxy + '&ac=videolist',
    '/?url=' + api + '/?ac=videolist',
    '/?url=' + encodeURIComponent(api + '/?ac=videolist'),
  ]) {
    const response = await run(base + '&wd=' + encodeURIComponent(term) + '&pg=2', { headers }, env);
    assert.deepEqual(await response.json(), { ok: true });
    const [target] = fetch.mock.calls.at(-1).arguments;
    assert.deepEqual([...new URL(target).searchParams], [
      ['id', '46'], ['ac', 'videolist'], ['wd', term], ['pg', '2'],
    ]);
  }
  const special = subscription.api_site.special.api;
  await run(special + '/?wd=' + encodeURIComponent(term), {}, env);
  const target = new URL(fetch.mock.calls.at(-1).arguments[0]);
  assert.equal(target.pathname, '/api/');
  assert.equal(target.searchParams.get('wd'), term);
});

test('only configured API origins and paths may reach fetch', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network request'); });
  for (const target of [
    'https://unlisted.example/api/vod', 'http://catalog.example/api/vod',
    'https://catalog.example:444/api/vod', 'https://catalog.example/detail',
    'https://catalog.example/api/vod/extra', 'https://catalog.example/api/vod/',
    'https://user:pass@catalog.example/api/vod', 'file:///example', 'invalid',
  ]) {
    const res = await run('/proxy?url=' + encodeURIComponent(target));
    assert.ok([400, 403].includes(res.status));
  }
  assert.equal((await run('/proxy')).status, 400);
  assert.equal((await run(proxy + '&url=x')).status, 400);
  assert.equal((await run(proxy, { method: 'POST' })).status, 405);
  assert.equal(fetch.mock.callCount(), 0);
});

test('GET and HEAD forward no credentials, cookies or untrusted response headers', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<script/>', {
    headers: { 'Set-Cookie': 'private=1', 'Content-Type': 'text/html' },
  }));
  for (const method of ['GET', 'HEAD']) {
    const res = await run(proxy + '&token=' + encodeURIComponent(env.ACCESS_TOKEN), {
      method, headers: { ...headers, Cookie: 'private=1', Range: 'bytes=1-5' },
    }, env);
    const [target, options] = fetch.mock.calls.at(-1).arguments;
    assert.equal(target, api);
    assert.equal(options.method, method);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.deepEqual([...new Headers(options.headers).keys()], ['accept']);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.match(res.headers.get('content-type'), /^text\/plain/);
    assert.equal(await res.text(), method === 'HEAD' ? '' : '<script/>');
  }
});

test('redirect, media, oversized data and network failures stay local', async t => {
  const large = new Uint8Array(1024 * 1024);
  const replies = [
    Response.redirect('https://other.example/'),
    new Response('video', { headers: { 'Content-Type': 'video/mp4' } }),
    new Response('', { headers: { 'Content-Length': '3000000' } }),
    new Response(new ReadableStream({ start(controller) {
      controller.enqueue(large);
      controller.enqueue(large);
      controller.enqueue(new Uint8Array(1));
      controller.close();
    } })),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (replies.length) return replies.shift();
    throw new Error('private details');
  });
  for (let i = 0; i < 5; i++) {
    const res = await run(proxy);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get('location'), null);
    assert.doesNotMatch(await res.text(), /private details/);
  }
  assert.equal(fetch.mock.callCount(), 5);
});

test('timeout aborts outstanding API requests', async t => {
  t.mock.method(globalThis, 'setTimeout', fn => queueMicrotask(fn));
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  assert.equal((await run(proxy)).status, 504);
});

test('the timeout also covers a stalled response body', async t => {
  const cancel = t.mock.fn();
  t.mock.method(globalThis, 'setTimeout', fn => setImmediate(fn));
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({ cancel })));
  assert.equal((await run(proxy)).status, 504);
  assert.equal(cancel.mock.callCount(), 1);
});
