import { yuetingAudio } from './yuetingAudio.js'
import { allowRelay } from './listenRoutes.js'

// 只加载构建时随 Worker 打包的模块，不运行订阅返回的代码。
const fail = (status, error) => Response.json({error}, {status})
const limit = 3 * 1024 * 1024

// 当前 Worker 兼容日期不支持 redirect: 'error'。所有回源请求都只访问已校验的地址。
async function fetchSource(url, init) {
  // Workers 默认不发送 User-Agent，部分来源会拒绝缺少客户端标识的请求。
  const headers = new Headers(init.headers)
  headers.set('User-Agent','MoeSource/1.0 (audiobook catalog)')
  const send = () => fetch(url, {...init, headers, redirect:'manual'})
  let response = await send()
  // 悦听吧的列表、目录和播放地址共用限流。只补试一次，不对整批封面发起重试。
  if (response.status === 429 && !init.body && typeof url === 'string' && url.startsWith('http://www.yuetingba.cn/')) {
    const after = response.headers.get('Retry-After')
    const wait = !after ? 1500 : /^\d+$/.test(after) ? Number(after)*1000 : Date.parse(after)-Date.now()
    if (wait <= 4000) {
      await response.body?.cancel()
      await new Promise(resolve=>setTimeout(resolve,Math.max(1000,wait)))
      init.signal.throwIfAborted()
      response = await send()
    }
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    throw Error('听书源地址发生跳转')
  }
  return response
}

async function bounded(response, max) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel()
    throw Error('来源暂不可用')
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max || chunks.length >= 8192) {
      await reader.cancel()
      throw Error('响应过大')
    }
    chunks.push(value)
  }
  return new Blob(chunks)
}

async function requestText(url, body) {
  const response = await fetchSource(url, {
    signal:AbortSignal.timeout(15000),
    ...(body && { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) }),
  })
  return (await bounded(response,limit)).text()
}

function book(source, url, item) {
  let cover = ''
  try {
    const pic = new URL(item.cover)
    if (pic.protocol === 'https:' && !pic.username && !pic.password && !pic.port) cover = pic.href
    else if (pic.origin === source.coverOrigin && source.coverPath?.test(pic.pathname))
      cover = url.origin + '/api/listen/' + source.id + '/cover?path=' + encodeURIComponent(pic.pathname)
  } catch { /* 没有封面时由客户端显示书名 */ }
  return {...item, source:source.id, sourceName:source.name, cover}
}

async function cached(request, ctx, seconds, load) {
  const cache = globalThis.caches?.default
  const hit = cache && await cache.match(request.url)
  if (hit) return hit
  const result = await load()
  result.headers.set('Cache-Control','public, max-age=' + seconds)
  if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(request.url,result.clone()).catch(()=>{}))
  return result
}

// 浏览器可能为一次播放连续请求几个区间。短暂复用同一章的地址，不保存音频。
const recentAudio = new Map()
async function play(source, request, id, chapter, relay) {
  const range = request.headers.get('Range')
  if (range && !/^bytes=(?:\d{1,14}-\d{0,14}|-\d{1,14})$/.test(range)) return fail(416,'无效的播放范围')
  const key = id + '/' + chapter
  const recent = source.id === 'yueting' && recentAudio.get(key)
  const reuse = recent && recent.until > Date.now()
  const target = new URL(reuse ? recent.href : await source.play(requestText,id,chapter))
  if (target.username || target.password) return fail(502,'播放地址不可用')
  // 部分 M4A 实际是 MP4 容器，源站标记为 LATM 会让浏览器直接拒播。
  const m4a = source.id === 'asmrmoon' && target.origin === 'https://cdn.asmrmoon.com' && /\.m4a$/i.test(target.pathname)
  if (relay) {
    if (target.protocol !== 'https:' || target.port || !relayHost(source.id,target.hostname)) return fail(502,'不支持转发该地址')
  } else if (!m4a) {
    if (target.protocol === 'https:' && !target.port) return Response.redirect(target.href,302)
    if (!source.audioOrigin || target.origin !== source.audioOrigin) return fail(502,'音频地址已变更')
  }
  if (source.id === 'yueting') {
    try {
      const result = await yuetingAudio(target, range, request.signal)
      if (result.ok && !reuse) {
        if (recentAudio.size >= 64) recentAudio.delete(recentAudio.keys().next().value)
        recentAudio.set(key,{href:target.href,until:Date.now()+30000})
      }
      return result
    } catch (error) {
      recentAudio.delete(key)
      throw error
    }
  }
  const res = await fetchSource(target, {signal:request.signal, headers:range ? {Range:range} : {}})
  const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  const type = relay ? relayType(mime,target.pathname) : m4a ? 'audio/mp4' : 'audio/mpeg'
  const valid = relay ? !!type : m4a ? ['audio/mp4a-latm','audio/mp4','audio/x-m4a'].includes(mime) : mime === 'audio/mpeg'
  if (![200,206].includes(res.status) || !valid) {
    await res.body?.cancel()
    return fail(502,'这章暂时不能播放')
  }
  const headers = new Headers({'Content-Type':type,'Cache-Control':'private, no-store'})
  for (const key of ['Content-Length','Content-Range','Accept-Ranges']) {
    const value = res.headers.get(key)
    if (value) headers.set(key,value)
  }
  return new Response(res.body,{status:res.status,headers})
}

function relayHost(id,host) {
  switch (id) {
    case 'asmrmoon': return ['mooncdn.asmrmoon.com','cdn.asmrmoon.com'].includes(host)
    case 'asmrone': return ['raw.kiko-play-niptan.one','fast.kiko-play-niptan.one'].includes(host)
    case 'asmrgay': return host==='asmr.121231234.xyz'
    case 'tingyou': return /(^|\.)fdhtbz\.cn$/.test(host)
    case 'tingshuwang': return host==='www.tingshuwang.cc'
    default: return false
  }
}

function relayType(mime,path) {
  if (/^audio\/(mpeg|mp3|mp4|aac|flac|x-flac|wav|wave|x-wav|ogg|opus|webm)$/.test(mime)) return mime
  if (mime==='audio/mp4a-latm' || mime==='audio/x-m4a') return 'audio/mp4'
  if (!['application/octet-stream','binary/octet-stream','video/mp4','application/ogg'].includes(mime)) return
  const types = new Map([['mp3','mpeg'],['m4a','mp4'],['aac','aac'],['wav','wav'],['ogg','ogg'],['opus','ogg'],['flac','flac']])
  const type = types.get(path.split('.').pop().toLowerCase())
  if (type) return 'audio/'+type
}

export async function listen(request, url, ctx, token) {
  const parts = url.pathname.match(/^\/api\/listen\/([a-z][a-z0-9_-]{0,39})\/(list|filters|book|play|lyrics|cover)(?:\/([\w-]{1,180}))?(?:\/([\w-]{1,180}))?$/)
  if (!parts) return fail(404,'听书地址无效')
  const [,key,action,id,chapter] = parts
  let source
  try { source = (await import('../sources/listen/' + key + '.mjs')).default }
  catch { return fail(404,'未找到听书源') }
  const track = action === 'play' || action === 'lyrics'
  if (source.id !== key || !!id !== (track || action === 'book') || !!chapter !== track ||
      (id && !source.bookId.test(id)) || (chapter && !source.chapterId.test(chapter))) return fail(400,'书籍或章节无效')
  const query = url.searchParams
  if (action === 'play') {
    const relay = query.has('relay')
    if (relay && !await allowRelay(token,key,query.get('relay'))) return fail(403,'播放授权已过期，请刷新页面')
    return play(source,request,id,chapter,relay)
  }
  if (action === 'lyrics') {
    if (!source.lyrics) return fail(404,'该来源没有字幕')
    return cached(request,ctx,3600,async()=>{
      const text = await source.lyrics(requestText,id,chapter)
      if (!text || text.length > 262144) throw Error('字幕暂不可用')
      return Response.json({text})
    })
  }
  if (action === 'cover') {
    const path = query.get('path') || ''
    if (!source.coverOrigin || !source.coverPath?.test(path)) return fail(404,'无效的封面')
    const target = new URL(path,source.coverOrigin)
    if (target.origin !== source.coverOrigin) return fail(404,'无效的封面')
    return cached(request,ctx,86400,async()=>{
      const res = await fetchSource(target,{signal:AbortSignal.timeout(10000)})
      const type = res.headers.get('content-type')?.split(';')[0] || ''
      if (!/^image\/(webp|jpeg|png)$/i.test(type)) throw Error('封面不可用')
      return new Response(await bounded(res,1500000),{headers:{'Content-Type':type}})
    })
  }
  if (action === 'filters') return cached(request,ctx,86400,async()=>
    Response.json(typeof source.types === 'function' ? await source.types(requestText) : source.types))
  if (action === 'book') {
    const batch = Number(query.get('batch') || 1)
    if (!Number.isInteger(batch) || batch<1 || batch>(source.batchSize?500:1)) return fail(400,'目录页无效')
    return cached(request,ctx,900,async()=>{
      const info = await source.detail(requestText,id,batch)
      if (info.book.id !== id || !info.chapters.length || info.chapters.some(ch=>!source.chapterId.test(ch.id))) throw Error('目录无效')
      return Response.json({...info,book:book(source,url,info.book),batchSize:source.batchSize})
    })
  }
  const section = query.get('section') || 'hot'
  const page = Number(query.get('page') || 1)
  const keyword = (query.get('q') || '').trim()
  if (!Number.isInteger(page) || page<1 || page>1000 || keyword.length>80 ||
      (!['latest','hot'].includes(section) && !(typeof source.types === 'function'
        ? source.sectionId?.test(section) : Object.hasOwn(source.types,section)))) return fail(400,'书目参数无效')
  return cached(request,ctx,keyword?300:900,async()=>{
    const {items,more} = await source.list(requestText,section,page,keyword)
    return Response.json({items:items.filter(b=>source.bookId.test(b.id)).map(b=>book(source,url,b)),more})
  })
}
