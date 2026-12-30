import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

const origin = 'https://source.example'
const base = origin + '/bangumi'
const env = {ACCESS_TOKEN:'private-proxy-token', ASSETS:{fetch:()=>new Response('homepage')}}
const call = (path,options) => worker.fetch(new Request(origin + path,options),env,{})
const get = (t,fn) => t.mock.method(globalThis,'fetch',fn)

test('Bangumi base can be pasted into both fields without taking the homepage or video route', async t => {
  const upstream = get(t,()=>{throw new Error('unexpected request')})
  for (const path of ['/bangumi','/bangumi/']) {
    const data = await (await call(path)).json()
    assert.equal(data.apiBaseUrl,base)
    assert.equal(data.imageBaseUrl,base)
    assert.equal(data.examples.calendar,base+'/calendar')
  }
  assert.equal(await (await call('/')).text(),'homepage')
  assert.equal((await call('/?url=https://video.example/vod')).status,401)
  assert.equal((await call('/proxy?url=https://api.bgm.tv/calendar')).status,401)
  assert.ok((await (await call('/health')).json()).bangumi)
  assert.equal(upstream.mock.callCount(),0)
})

test('API, encoded URL and cover forms retain queries, public caching and no credentials',async t=>{
  const upstream = get(t,async()=>Response.json({ok:true},{headers:{'Set-Cookie':'id=private','CF-Test':'hidden','ETag':'test'}}))
  const paths = [
    ['/bangumi/calendar','api.bgm.tv/calendar',1800],
    ['/calendar','api.bgm.tv/calendar',1800],
    ['/bangumi/v0/subjects/123?x=1','api.bgm.tv/v0/subjects/123?x=1',21600],
    ['/v0/subjects/1','api.bgm.tv/v0/subjects/1',21600],
    ['/bangumi/v0/episodes?subject_id=1','api.bgm.tv/v0/episodes?subject_id=1',300],
    ['/?url=https%3A%2F%2Fapi.bgm.tv%2Fcalendar','api.bgm.tv/calendar',1800],
    ['/bangumi/?url=https://api.bgm.tv/calendar','api.bgm.tv/calendar',1800],
    ['/bangumi/https://lain.bgm.tv/pic/cover/l/a.jpg?size=1','lain.bgm.tv/pic/cover/l/a.jpg?size=1',2592000],
    ['/https:/r.bgm.tv/a.png','r.bgm.tv/a.png',2592000],
    ['/bangumi/http:/chii.in/a.webp','chii.in/a.webp',2592000],
    ['/bangumi/'+encodeURIComponent('https://img.bangumi.tv/b.gif?v=1'),'img.bangumi.tv/b.gif?v=1',2592000]
  ]
  for (const [path,destination,ttl] of paths) {
    const res=await call(path,{headers:{Cookie:'secret',Authorization:'Bearer secret','X-Header':'secret'}})
    assert.equal(res.status,200,path)
    assert.equal(res.headers.get('access-control-allow-origin'),'*')
    assert.equal(res.headers.get('etag'),'test')
    assert.equal(res.headers.get('set-cookie'),null)
    assert.equal(res.headers.get('cf-test'),null)
    const [target,init]=upstream.mock.calls.at(-1).arguments
    assert.equal(target.href,'https://'+destination)
    assert.equal(init.redirect,'manual')
    assert.equal(init.cf.cacheTtlByStatus[200],ttl)
    assert.equal(init.cf.cacheTtlByStatus['201-599'],-1)
    assert.match(init.headers.get('User-Agent'),/MoeSource/)
    for(const name of ['Cookie','Authorization','X-Header']) assert.equal(init.headers.get(name),null)
  }
})

test('Bangumi rejects unapproved hosts, credentials, ports and invalid targets before dispatch',async t=>{
  const upstream=get(t,()=>Response.json({}))
  for (const addr of ['https://example.com','https://api.bgm.tv.example.org/calendar','https://notbgm.tv/',
    'https://user@bgm.tv','https://bgm.tv:8080','file:///tmp/blocked','not-a-url']) {
    const res=await call('/bangumi?url='+encodeURIComponent(addr))
    assert.ok([400,403].includes(res.status))
  }
  assert.equal((await call('/bangumi/https://other.example/img.png')).status,403)
  assert.equal((await call('/bangumi/v0/subjects/1?access_token=private')).status,403)
  assert.equal((await call('/bangumi/?url=https://api.bgm.tv&url=https://bgm.tv')).status,400)
  assert.equal((await call('/bangumi/calendar',{method:'DELETE'})).status,405)
  assert.equal(upstream.mock.callCount(),0)
})

test('CORS preflight, uncached JSON searches, HEAD and image streaming',async t=>{
  const upstream=get(t,async (url,init)=>{
    if (init.method==='POST') {
      assert.equal(init.cf,undefined)
      assert.deepEqual(await new Response(init.body).json(),{keyword:'demo'})
      return Response.json({data:[]})
    }
    return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/jpeg'}})
  })
  const path='/bangumi/v0/search/subjects'
  const preflight=await call(path,{method:'OPTIONS'})
  assert.equal(preflight.status,204)
  assert.match(preflight.headers.get('Access-Control-Allow-Methods'),/POST/)
  const init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({keyword:'demo'})}
  assert.equal((await call('/bangumi/calendar',init)).status,405)
  assert.equal((await call(path,{...init,headers:{}})).status,415)
  const search=await call(path,init)
  assert.equal(search.status,200)
  assert.equal(search.headers.get('cache-control'),'no-store')
  const image='/bangumi/https://lain.bgm.tv/a.jpg'
  assert.equal((await call(image,{method:'HEAD'})).body,null)
  const res=await call(image)
  assert.equal(res.headers.get('content-type'),'image/jpeg')
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],[1,2,3])
  assert.equal(upstream.mock.callCount(),3)
})

test('relative and allowed redirects stay on the proxy, external redirects and HTML are refused',async t=>{
  const upstream=get(t,async()=>new Response(null,{status:302,headers:{Location:'../2'}}))
  const path='/bangumi/v0/subjects/1'
  assert.equal((await call(path)).headers.get('location'),base+'/https://api.bgm.tv/v0/2')
  upstream.mock.mockImplementation(async()=>Response.redirect('https://lain.bgm.tv/pic/a.jpg'))
  assert.equal((await call(path)).headers.get('location'),base+'/https://lain.bgm.tv/pic/a.jpg')
  upstream.mock.mockImplementation(async()=>Response.redirect('https://example.com/a.jpg'))
  assert.equal((await call(path)).status,502)
  upstream.mock.mockImplementation(async()=>new Response('<html>blocked</html>',{headers:{'Content-Type':'text/html'}}))
  const res=await call(path)
  assert.equal(res.status,502)
  assert.doesNotMatch(await res.text(),/blocked/)
  upstream.mock.mockImplementation(async()=>{throw new Error('test secret')})
  assert.doesNotMatch(await (await call(path)).text(),/test secret/)
})
