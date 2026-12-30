import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { lyrics } from './music/lyrics.js'
import { mediaUrl, MusicClient, supports } from './music/upstream.js'

const queries = ['search', 'song', 'playlist', 'album', 'artist']
const callbacks = ['url', 'pic', 'lrc']
const validId = /^[\w-]{1,128}$/

function error(status, message) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

// 旧播放器保留的回调链接使用 server + type + id 的 HMAC-SHA1 十六进制摘要。
function signature(key, server, type, id) {
  return createHmac('sha1', key).update(server + type + id).digest('hex')
}

function authorize(params, expected) {
  return ['auth', 'token'].some(name => {
    const value = params.get(name)
    return /^[0-9a-f]{40}$/i.test(value) &&
      timingSafeEqual(Buffer.from(value, 'hex'), Buffer.from(expected, 'hex'))
  })
}

function tracks(result, server, origin, key, type, id) {
  // 酷狗的单曲详情没有走 core 的数组格式化。
  if (server === 'kugou' && type === 'song' && result?.songName) {
    result = [{ id, name: result.songName, artist: [result.singerName || ''],
      album: result.albumName || '', source: server, url_id: id, pic_id: id, lyric_id: id }]
  }
  if (!Array.isArray(result)) throw new Error('Invalid track list')
  function callback(type, value) {
    if (value == null || !validId.test(value)) return ''
    const id = String(value)
    const auth = signature(key, server, type, id)
    return origin + '/api?' + new URLSearchParams({ server, type, id, auth })
  }
  return result.filter(track => track?.name && track.url_id != null && validId.test(track.url_id))
    .map(track => ({
      ...track,
      author: track.artist.join(' / '),
      url: callback('url', track.url_id),
      pic: callback('pic', track.pic_id),
      lrc: callback('lrc', track.lyric_id),
    }))
}

async function redirect(client, server, type, id) {
  let location
  try {
    const data = JSON.parse(await client[type](id))
    location = mediaUrl(server, data.url)
  } catch (cause) {
    if (server !== 'netease' || type !== 'url') throw cause
  }
  if (!location && server === 'netease' && type === 'url') {
    location = 'https://music.163.com/song/media/outer/url?id=' + id + '.mp3'
  }
  if (!location) return error(404, 'Media unavailable')
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } })
}

export async function music(request, env = {}, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return error(405, 'Method not allowed')
  const { origin, searchParams: params } = new URL(request.url)
  const server = params.get('server') || 'netease'
  const type = params.get('type') || 'search'
  const id = (params.get('id') ?? (type === 'search' ? 'hello' : '')).trim()
  const key = env.METING_TOKEN || 'token'
  if (!supports(server) || !queries.includes(type) && !callbacks.includes(type)) {
    return error(400, 'Unsupported music server or type')
  }
  if (!id || id.length > 256 || (type !== 'search' && !validId.test(id))) {
    return error(400, 'Invalid music id')
  }
  if (callbacks.includes(type) && !authorize(params, signature(key, server, type, id))) {
    return error(403, 'Invalid callback signature')
  }
  try {
    const client = new MusicClient(server, env)
    if (type === 'url' || type === 'pic') return await redirect(client, server, type, id)
    const result = JSON.parse(await client[type === 'lrc' ? 'lyric' : type](id))
    if (type === 'lrc') {
      return new Response(lyrics(result), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    }
    return Response.json(tracks(result, server, origin, key, type, id))
  } catch {
    return error(502, 'Music provider unavailable')
  }
}
