// Bangumi API and cover routes compatible with MoonTVPlus and MoeBLog.
const api = 'https://api.bgm.tv'
const prefix = '/bangumi'
const absolute = /^https?(?::|%3a)(?:\/|%2f)/i
const imagePath = /\.(?:avif|webp|png|jpe?g|gif|svg)$/i
const redirectCodes = new Set([301,302,303,307,308])
const failure = (status, error) => Response.json({error}, {status, headers:{'Cache-Control':'no-store'}})

function allowed(url) {
  return ['http:','https:'].includes(url.protocol) && !url.username && !url.password &&
    !url.port && !url.hash && (/(^|\.)(bgm\.tv|bangumi\.tv)$/.test(url.hostname) || url.hostname === 'chii.in') &&
    ![...url.searchParams.keys()].some(key => /^(?:access_token|token|authorization|cookie|password)$/i.test(key))
}

export function isBangumiRoute(url) {
  const {pathname:path,searchParams:params} = url
  if (path === prefix || path.startsWith(prefix + '/') || path === '/calendar' ||
      path.startsWith('/v0/') || absolute.test(path.slice(1))) return true
  // Other /?url= requests still belong to the signed video proxy.
  if (path !== '/' || !params.has('url')) return false
  try { return allowed(new URL(params.get('url'))) } catch { return false }
}

function destination(url, path) {
  if ((!path || path === '/') && url.searchParams.has('url')) {
    if (url.searchParams.getAll('url').length !== 1) throw new Error()
    return new URL(url.searchParams.get('url'))
  }
  let raw = path.slice(1)
  if (absolute.test(raw)) {
    if (!/^https?:\//i.test(raw)) raw = decodeURIComponent(raw)
    // Some clients merge the two slashes in the embedded image URL.
    const target = new URL(raw.replace(/^(https?):\/+/i, '$1://'))
    if (url.search) target.search = url.search
    return target
  }
  const target = new URL(api)
  target.pathname = path
  target.search = url.search
  return target
}

function lifetime(target) {
  if (imagePath.test(target.pathname)) return 30 * 86400
  if (target.pathname === '/calendar') return 1800
  if (target.pathname.startsWith('/v0/subjects/')) return 21600
  return 300
}

function outgoingHeaders(request, target) {
  const headers = new Headers({
    'User-Agent':'KonoLLo/MoeSource/1.0 (https://github.com/KonoLLo/MoeSource)',
    'Origin':'https://bgm.tv',
    'Referer':'https://bgm.tv/',
    'Accept':imagePath.test(target.pathname) ? 'image/*' : 'application/json, text/plain, */*'
  })
  for (const name of ['Range','If-None-Match','If-Modified-Since']) {
    const value = request.headers.get(name)
    if (value) headers.set(name,value)
  }
  return headers
}

function relay(upstream, target, base, method, ttl) {
  const {status,body} = upstream
  const headers = new Headers({'X-Proxy-By':'MoeSource Bangumi','Cache-Control':'no-store'})
  if (redirectCodes.has(status)) {
    const location = upstream.headers.get('Location')
    if (!location) return failure(502,'Bangumi 没有返回跳转地址')
    const next = new URL(location,target)
    if (!allowed(next)) return failure(502,'Bangumi 跳转目标不受支持')
    next.protocol = 'https:'
    headers.set('Location',base + '/' + next.href)
    return new Response(null,{status,headers})
  }
  const type = upstream.headers.get('Content-Type') || ''
  // Never serve an upstream document as executable content on the app origin.
  if (type && !/^(?:image\/[\w.+-]+|application\/(?:[\w.-]+\+)?json|text\/plain)(?:;|$)/i.test(type))
    return failure(upstream.ok ? 502 : status,'Bangumi 返回了不支持的内容')
  for (const name of ['Content-Type','Last-Modified','ETag','Content-Range','Accept-Ranges','Retry-After']) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name,value)
  }
  if (method !== 'POST' && status === 200 && !/private|no-store/i.test(upstream.headers.get('Cache-Control') || ''))
    headers.set('Cache-Control','public, max-age=' + Math.min(ttl, imagePath.test(target.pathname) ? 86400 : 300))
  return new Response(method === 'HEAD' ? null : body, {status,headers})
}

export async function bangumi(request, url) {
  const base = url.origin + prefix
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname
  const {method} = request
  if (!['GET','HEAD','POST'].includes(method)) return failure(405,'不支持此请求方式')
  if ((!path || path === '/') && !url.searchParams.has('url')) {
    if (method === 'POST') return failure(405,'请使用 GET 或 HEAD')
    return Response.json({ok:true, name:'MoeSource Bangumi', apiBaseUrl:base, imageBaseUrl:base,
      examples:{calendar:base+'/calendar', subject:base+'/v0/subjects/1',
        image:base+'/https://lain.bgm.tv/pic/cover/l/demo.jpg',
        queryProxy:base+'/?url='+encodeURIComponent(api+'/calendar')}})
  }
  let target
  try { target = destination(url,path) } catch { return failure(400,'Bangumi 地址格式错误') }
  if (!allowed(target)) return failure(403,'只支持 Bangumi 地址')
  target.protocol = 'https:'
  const headers = outgoingHeaders(request,target)
  const ttl = lifetime(target)
  const init = {method, headers, redirect:'manual', signal:AbortSignal.timeout(10000)}
  if (method === 'POST') {
    if (target.origin !== api || !/^\/v0\/search\/[a-z]+\/?$/.test(target.pathname))
      return failure(405,'POST 仅用于 Bangumi 搜索')
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
      return failure(415,'搜索请求需要 JSON')
    if (Number(request.headers.get('Content-Length')) > 65536) return failure(413,'搜索请求过大')
    headers.set('Content-Type','application/json')
    init.body = request.body
    init.duplex = 'half'
  } else if (method === 'GET' && !headers.has('Range')) {
    init.cf = {cacheEverything:true, cacheTtlByStatus:{'200':ttl,'201-599':-1}}
  }
  try {
    return relay(await fetch(target,init),target,base,method,ttl)
  } catch {
    return failure(init.signal.aborted ? 504 : 502,'Bangumi 请求失败')
  }
}
