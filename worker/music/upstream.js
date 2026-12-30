import Meting from '@meting/core'

// @meting/core 1.6.0 的请求入口。按平台限定目的主机，避免在跳转中转发 Cookie。
const hosts = {
  netease: ['music.163.com'],
  tencent: ['c.y.qq.com', 'u.y.qq.com'],
  kugou: ['mobilecdn.kugou.com', 'm.kugou.com', 'media.store.kugou.com',
    'trackercdn.kugou.com', 'krcs.kugou.com', 'lyrics.kugou.com'],
  baidu: ['musicapi.taihe.com'],
  kuwo: ['www.kuwo.cn', 'm.kuwo.cn'],
}

const mediaDomains = {
  netease: ['music.126.net', 'music.163.com'],
  tencent: ['qqmusic.qq.com', 'qqmusic.tc.qq.com', 'gtimg.cn', 'y.qq.com'],
  kugou: ['kugou.com', 'kgimg.com'],
  baidu: ['taihe.com', 'baidu.com', 'bdstatic.com', 'qianqian.com'],
  kuwo: ['kuwo.cn', 'kwcdn.com'],
}

export function supports(server) {
  return Object.hasOwn(hosts, server)
}

function secureUrl(input) {
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) {
    throw new Error('Invalid upstream URL')
  }
  url.protocol = 'https:'
  return url
}

export function mediaUrl(server, input) {
  if (!input) return null
  const url = secureUrl(input)
  const allowed = mediaDomains[server].some(domain =>
    url.hostname === domain || url.hostname.endsWith('.' + domain))
  if (!allowed) throw new Error('Unexpected media host')
  return url.href
}

export class MusicClient extends Meting {
  constructor(server, env) {
    super(server)
    this.format(true)
    const cookie = env[`METING_COOKIE_${server.toUpperCase()}`]
    if (cookie) this.cookie(cookie)
    if (server === 'netease' && env.METING_NETEASE_REAL_IP) {
      this.header['X-Real-IP'] = env.METING_NETEASE_REAL_IP
    }
  }

  async _curl(input, payload) {
    const url = secureUrl(input)
    if (!hosts[this.server].includes(url.hostname)) throw new Error('Unexpected API host')
    const headers = new Headers(this.header)
    headers.delete('Host')
    headers.delete('Connection')
    let body = payload
    if (body && typeof body === 'object' && !ArrayBuffer.isView(body)) {
      body = new URLSearchParams(body).toString()
      headers.set('Content-Type', 'application/x-www-form-urlencoded')
    }
    const response = await fetch(url, {
      method: body == null ? 'GET' : 'POST',
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('Music provider request failed')
    this.raw = await response.text()
    return this
  }
}
