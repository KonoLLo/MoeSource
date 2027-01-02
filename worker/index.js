import { listen } from './listen.js'
import { listenFeed } from './listenRoutes.js'
import { music } from './music.js'
import { unlockPanel } from './music/access.js'
import { bangumi, isBangumiRoute } from './bangumi.js'
import { video, videoSources } from './video.js'
import config from '../sources/video.json' with { type: 'json' }

const videoPaths = new Set(['/tv','/proxy'])
const videoFiles = new Set(videoSources.flatMap(name => ['/video/'+name+'.json', '/video/'+name+'.txt']))
const musicPaths = new Set(['/api','/music'])
const status = (code, message) => Response.json({error:message},{status:code})

async function dispatch(request, env, ctx, url, isBangumi) {
  const {pathname,searchParams} = url
  if (request.method === 'OPTIONS') return new Response(null,{status:204})
  if (isBangumi) return bangumi(request,url)
  if (pathname === '/music/unlock') return unlockPanel(request,env)
  if (pathname === '/api/listen/routes' && request.method === 'POST') return listenFeed(request,url,env)
  if (!['GET','HEAD'].includes(request.method)) return status(405,'仅支持 GET 和 HEAD')
  if (pathname === '/listen/index.json' && url.search) return listenFeed(request,url,env)
  if (pathname.startsWith('/api/listen/')) return listen(request, url, ctx, env.ACCESS_TOKEN)
  if (pathname === '/health') return Response.json({ok:true,music:true,bangumi:true,video:Object.keys(config.api_site).length,proxy:!!env.ACCESS_TOKEN})
  if (musicPaths.has(pathname)) return music(request,env,ctx)
  if (videoPaths.has(pathname) || (pathname === '/' && (searchParams.has('url') || searchParams.has('format')))) {
    const proxy = pathname === '/proxy' || searchParams.has('url') ||
      ['1','3','proxy','proxy-base58'].includes(searchParams.get('format'))
    // A missing secret must never turn an authenticated proxy into an open one.
    if (proxy && !env.ACCESS_TOKEN) return status(503, '尚未配置视频代理令牌')
    return video(request, proxy ? env : {}, ctx, config)
  }
  if (pathname.startsWith('/video/') && !videoFiles.has(pathname)) return status(404,'未找到视频订阅')
  if (env.ASSETS) {
    const asset = new URL(request.url)
    if (pathname === '/') asset.pathname = '/index.html'
    return env.ASSETS.fetch(new Request(asset, request))
  }
  return status(404,'未找到接口')
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const isBangumi = isBangumiRoute(url)
    let result
    try { result = await dispatch(request, env, ctx, url, isBangumi) }
    catch { result = status(502, '上游暂时不可用') }
    const headers = new Headers(result.headers)
    const page = result.headers.get('content-type')?.startsWith('text/html')
    if (!page) {
      headers.set('Access-Control-Allow-Origin','*')
      headers.set('Access-Control-Allow-Methods',isBangumi ? 'GET, HEAD, POST, OPTIONS'
        : ['/music/unlock','/api/listen/routes'].includes(url.pathname) ? 'POST, OPTIONS' : 'GET, HEAD, OPTIONS')
      headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, Range, X-Listen-Probe')
      headers.set('Access-Control-Max-Age','3600')
      headers.set('Content-Security-Policy',"default-src 'none'; sandbox")
    }
    headers.set('X-Content-Type-Options','nosniff')
    headers.set('Referrer-Policy','no-referrer')
    if (!headers.has('Cache-Control')) headers.set('Cache-Control','private, no-store')
    return new Response(request.method === 'HEAD' ? null : result.body,{status:result.status, headers})
  }
}
