import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { music } from '../worker/music.js'
import { lyrics } from '../worker/music/lyrics.js'
import { MusicClient } from '../worker/music/upstream.js'

const origin = 'https://player.example'
const netease = { id: 88, name: '星空', ar: [{ name: '甲' }, { name: '乙' }],
  al: { name: '夜', picUrl: 'https://p3.music.126.net/image/1234567890123456789.jpg' } }
const fixture = { playlist: { tracks: [netease] } }
const request = (path, env) => music(new Request(new URL(path, origin)), env)
const auth = (server, type, id, key = 'token') =>
  createHmac('sha1', key).update(server + type + id).digest('hex')
const callback = (type, server = 'netease') =>
  '/api?server=' + server + '&type=' + type + '&id=88&token=' + auth(server, type, 88)

test('歌单使用当前站点生成可验证回调，忽略外部 Cookie 和随机参数', async t => {
  const env = { METING_TOKEN: 'test-only-signing-key', METING_NETEASE_REAL_IP: '192.0.2.1' }
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json(fixture))
  const response = await music(new Request(origin + '/music?server=netease&type=playlist&id=1&r=42&_t=123',
    { headers: { Cookie: 'private=test', Authorization: 'Bearer test' } }), env)
  assert.equal(response.status, 200)
  const [track] = await response.json()
  assert.equal(track.name, '星空')
  assert.deepEqual(track.artist, ['甲', '乙'])
  assert.equal(track.author, '甲 / 乙')
  assert.equal(track.album, '夜')
  for (const [type, id] of [['url', '88'], ['pic', '1234567890123456789'], ['lrc', '88']]) {
    const link = new URL(track[type])
    assert.equal(link.origin + link.pathname, origin + '/api')
    assert.deepEqual(Object.fromEntries(link.searchParams), {
      server: 'netease', type, id, auth: auth('netease', type, id, env.METING_TOKEN),
    })
  }
  const pic = await request(track.pic, env)
  assert.equal(pic.status, 302)
  assert.match(pic.headers.get('location'), /^https:\/\/p3\.music\.126\.net\/.+\/1234567890123456789\.jpg/)
  assert.equal(upstream.mock.callCount(), 1)
  const [url, init] = upstream.mock.calls[0].arguments
  assert.equal(url.origin, 'https://music.163.com')
  assert.equal(init.redirect, 'manual')
  assert.equal(init.headers.get('X-Real-IP'), '192.0.2.1')
  assert.doesNotMatch(init.headers.get('Cookie') || '', /private=test/)
  assert.equal(init.headers.get('Authorization'), null)
})

test('网易云单曲查询与签名播放回调都使用平台 Cookie，响应不包含账号凭据', async t => {
  const secret = 'MUSIC_U=fixture-user; __csrf=fixture-csrf'
  const env = { METING_COOKIE_NETEASE: secret, METING_TOKEN: 'local-test-key' }
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://music.163.com')
    assert.equal(options.headers.get('Cookie'), secret)
    return Response.json(url.pathname.includes('/song/detail')
      ? { songs: [netease] }
      : { data: [{ url: 'https://m701.music.126.net/sample.mp3' }] })
  })
  const result = await request('/api?server=netease&type=song&id=88', env)
  const raw = await result.text()
  assert.equal(result.status, 200)
  assert.doesNotMatch(raw, /fixture-user|fixture-csrf/)
  const playback = await music(new Request(JSON.parse(raw)[0].url), env)
  assert.equal(playback.status, 302)
  assert.equal(playback.headers.get('location'), 'https://m701.music.126.net/sample.mp3')
  assert.equal(upstream.mock.callCount(), 2)
})

test('默认搜索、歌手、专辑和单曲采用一致格式', async t => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ songs: [netease], hotSongs: [netease], result: { songs: [netease] } }))
  for (const path of ['/api', '/api?type=search&id=星空', '/api?type=song&id=88',
    '/api?type=artist&id=42', '/api?type=album&id=42']) {
    const result = await request(path)
    assert.equal(result.status, 200, path)
    const [item] = await result.json()
    assert.equal(item.name, '星空')
    assert.equal(item.id, 88)
  }
})

test('只向所选平台发送其专属 Cookie，各平台保留独立的元数据格式', async t => {
  const providers = {
    tencent: ['c.y.qq.com', { data: { cdlist: [{ songlist: [
      { mid: 'a001', name: '歌', singer: [{ name: '甲' }], album: { title: '夜', mid: 'b001' } },
    ] }] } }],
    kugou: ['mobilecdn.kugou.com', { data: { info: [{ filename: '甲 - 歌', hash: 'abc' }] } }],
    kuwo: ['www.kuwo.cn', { data: { musicList: [{ rid: 1, name: '歌', artist: '甲' }] } }],
    baidu: ['musicapi.taihe.com', { content: [{ song_id: 1, title: '歌', author: '甲' }] }],
  }
  const env = { METING_COOKIE_NETEASE: 'test=netease' }
  for (const name of Object.keys(providers)) env['METING_COOKIE_' + name.toUpperCase()] = 'test=' + name
  const upstream = t.mock.method(globalThis, 'fetch', async url =>
    Response.json(Object.values(providers).find(([host]) => host === url.hostname)[1]))
  for (const [server, [host]] of Object.entries(providers)) {
    const response = await request('/api?type=playlist&id=1&server=' + server, env)
    assert.equal(response.status, 200, server)
    const [song] = await response.json()
    assert.equal(song.author, '甲')
    assert.equal(song.name, '歌')
    const [url, init] = upstream.mock.calls.at(-1).arguments
    assert.equal(url.origin, 'https://' + host)
    assert.equal(init.headers.get('Cookie'), 'test=' + server)
    assert.equal(init.redirect, 'manual')
  }
  const client = new MusicClient('netease', env)
  await assert.rejects(client._curl('https://music.163.com.invalid/'), /Unexpected API host/)
  upstream.mock.mockImplementation(async () => Response.redirect('https://other.invalid/'))
  assert.equal((await request('/api?type=playlist&id=1', env)).status, 502)
  assert.equal(upstream.mock.callCount(), 5)
})

test('不合法的参数、签名或跨平台回调不发出请求', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  for (const query of ['type=constructor', 'server=__proto__', 'type=song&id=../x', 'type=playlist&id=']) {
    assert.equal((await request('/api?' + query)).status, 400)
  }
  const link = callback('lrc')
  for (const path of ['/api?type=url&id=88', '/api?type=pic&id=88&auth=xxx', link.replace('88', '89'),
    link.replace('lrc', 'url'), link.replace('netease', 'kuwo')]) {
    assert.equal((await request(path)).status, 403)
  }
  assert.equal((await request(link, { METING_TOKEN: 'rotated-test-key' })).status, 403)
  assert.equal(upstream.mock.callCount(), 0)
})

test('播放链接升级 HTTPS，网易云不可用时跳转官方外链', async t => {
  let url = 'http://m701.music.126.net/song.mp3?x=1'
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [{ url }] }))
  const play = () => request(callback('url'))
  const result = await play()
  assert.equal(result.status, 302)
  assert.equal(result.headers.get('location'), 'https://m701.music.126.net/song.mp3?x=1')
  const fallback = 'https://music.163.com/song/media/outer/url?id=88.mp3'
  for (url of [null, 'https://music.126.net.invalid/test', 'javascript:alert(1)']) {
    assert.equal((await play()).headers.get('location'), fallback)
  }
  upstream.mock.mockImplementation(async () => { throw new Error('offline') })
  assert.equal((await play()).headers.get('location'), fallback)
})

test('歌词输出纯文本，处理多时间标签、译文和缺省小数', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    lrc: { lyric: '[ar:artist]\n[00:03][0:01.2]Hi\r\n[00:02.123]Hello' },
    tlyric: { lyric: '[00:01.20]嗨\n[00:02.123]Hello' },
  }))
  const response = await request(callback('lrc'))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Content-Type'), /^text\/plain/)
  assert.equal(await response.text(), '[00:01.200]Hi / 嗨\n[00:02.123]Hello\n[00:03.000]Hi')
  assert.equal(lyrics({ lyric: '纯音乐' }), '纯音乐')
  assert.equal(lyrics({ tlyric: '[03:00]尾声' }), '[03:00.000]尾声')
  assert.equal(lyrics({}), '')
})

test('错误响应不回显上游异常或配置', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('test-only-value') })
  const response = await request('/api?type=playlist&id=42', { METING_COOKIE_NETEASE: 'test-only-value' })
  assert.equal(response.status, 502)
  assert.doesNotMatch(await response.text(), /test-only-value/)
})
