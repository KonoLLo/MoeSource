const encoder = new TextEncoder()
async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const bytes = await crypto.subtle.sign('HMAC',key,encoder.encode(text))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
const grant = (token,id) => sign(token,'listen/source/'+id)
const fail = (status,error) => Response.json({error},{status})
const modes = ['direct','smart','proxy']
const keyPattern = /^[a-z][a-z0-9_-]{0,39}$/

export async function listenFeed(request,url,env) {
  const issue = request.method === 'POST'
  const scope=url.searchParams.get('scope')
  if (scope && !['normal','special'].includes(scope)) return fail(400,'订阅范围无效')
  async function list() {
    const asset = await env.ASSETS.fetch(new URL('/listen/index.json',url).href)
    const rows = await asset.json()
    return scope ? rows.filter(row=>!!row.special===(scope==='special')) : rows
  }
  if (!issue && scope && url.searchParams.size===1) return Response.json(await list())
  if (!env.ACCESS_TOKEN) return fail(503,'请先配置 ACCESS_TOKEN')
  if (issue && request.headers.get('Authorization') !== 'Bearer '+env.ACCESS_TOKEN) return fail(403,'代理令牌无效')
  const params = new URLSearchParams(url.search)
  const sig = params.get('sig')
  params.delete('sig')
  const mode = params.get('mode')
  if (!modes.includes(mode) || params.toString().length > 1500 ||
      [...params.keys()].some(k=>!['mode','scope','prefer',...modes].includes(k) || params.getAll(k).length!==1))
    return fail(400,'线路参数无效')
  const mac = await sign(env.ACCESS_TOKEN,'listen/feed/'+params)
  if (!issue && sig !== mac) return fail(403,'请重新生成听书订阅')
  const rows = await list()
  const overrides = new Map()
  for (const route of modes) {
    if (!params.has(route)) continue
    for (const id of params.get(route).split(',')) {
      if (!keyPattern.test(id) || overrides.has(id)) return fail(400,'线路选择重复或无效')
      overrides.set(id,route)
    }
  }
  if (issue) {
    const probe = request.headers.get('X-Listen-Probe')
    if (probe && rows.some(row=>row.id===probe)) {
      const expires=Math.floor(Date.now()/1000)+180
      const mac=await sign(await grant(env.ACCESS_TOKEN,probe),'listen/play/'+probe+'/'+expires)
      return Response.json({ticket:expires+'.'+mac})
    }
    params.set('sig',mac)
    return Response.json({url:url.origin+'/listen/index.json?'+params})
  }
  return Response.json(await Promise.all(rows.map(async row=>{
    const route = row.id==='yueting' ? 'direct' : overrides.get(row.id) || mode
    if (route==='direct') return row
    const preferProxy=route==='smart' && params.get('prefer')?.split(',').includes(row.id)
    return {...row,route,preferProxy:!!preferProxy,grant:await grant(env.ACCESS_TOKEN,row.id)}
  })))
}

export async function allowRelay(token,id,ticket) {
  if (!token || !/^\d{10}\.[0-9a-f]{64}$/.test(ticket)) return false
  const [expires,mac] = ticket.split('.')
  const now = Math.floor(Date.now()/1000)
  return Number(expires)>now && Number(expires)<=now+90000 &&
    mac===await sign(await grant(token,id),'listen/play/'+id+'/'+expires)
}
