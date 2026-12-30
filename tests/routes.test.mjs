import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import config from '../sources/video.json' with { type: 'json' }

const call=(route, env={},options)=>worker.fetch(new Request('https://media.example'+route, options),env,{})
test('configured API addresses are public HTTPS endpoints with no embedded credentials',()=>{
  assert.ok(Object.keys(config.api_site).length)
  for (const [key,site] of Object.entries(config.api_site)){
    const url=new URL(site.api)
    assert.equal(url.protocol,'https:')
    assert.match(url.hostname,/^[a-z0-9.-]+\.[a-z]{2,}$/i)
    assert.equal(url.username+url.password+url.port+url.search+url.hash,'')
    assert.ok(site.name && !key.includes(','))
  }
})
test('public reads and the authenticated proxy share CORS, but no public proxy is created',async()=>{
  const env={ACCESS_TOKEN:'private-token',ASSETS:{fetch: req=> new Response(new URL(req.url).pathname, {
    headers:{'Content-Type':'text/html; charset=utf-8'}
  })}}
  const health=await call('/health',env)
  assert.equal(health.status,200)
  assert.equal((await health.json()).video,Object.keys(config.api_site).length)
  assert.equal((await call('/proxy?url=https://example.org/')).status,503)
  for(const path of ['/proxy?url=https://example.org/','/?url=https://example.org/','/tv?format=proxy','/?format=1','/tv?source=standard&format=3']){
    const resp=await call(path,env)
    assert.equal(resp.status,401)
    assert.equal(resp.headers.get('access-control-allow-origin'),'*')
  }
  const raw=await call('/tv?format=raw',env)
  assert.equal(raw.status,200)
  assert.deepEqual(await raw.json(),config)
  assert.equal((await call('/api?server=unknown',env)).status,400)
  assert.equal((await call('/api',env,{method:'OPTIONS'})).status,204)
  assert.equal((await call('/music',env,{method:'POST'})).status,405)
  const homepage=await call('/',env)
  assert.equal(await homepage.text(),'/index.html')
  assert.equal(homepage.headers.has('Content-Security-Policy'),false)
  assert.equal(await (await call('/comic/index.json',env)).text(),'/comic/index.json')
})
test('only the three published video subscriptions are served as assets', async () => {
  const env={ASSETS:{fetch: req=>new Response(new URL(req.url).pathname)}}
  for (const ext of ['json','txt']) {
    for (const name of ['standard','lite','full']) {
      const path = '/video/'+name+'.'+ext
      assert.equal(await (await call(path,env)).text(),path)
    }
    for (const name of ['jin18','jingjian','index']) {
      assert.equal((await call('/video/'+name+'.'+ext,env)).status,404)
    }
  }
})
test('Meting unlock requires a distinct secret and returns a non-cacheable panel only on success', async () => {
  const path='/music/unlock'
  const env={METING_PASSWORD:'test-panel-only'}
  const post=(password,vars=env)=>call(path,vars,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})})
  for (const other of [{},{METING_PASSWORD:' '},{...env,ACCESS_TOKEN:env.METING_PASSWORD},{...env,METING_TOKEN:env.METING_PASSWORD}])
    assert.equal((await post('test-panel-only',other)).status,503)
  assert.equal((await call(path,env)).status,405)
  assert.equal((await call(path,env,{method:'POST',body:'{}'})).status,400)
  assert.equal((await post('a'.repeat(2049))).status,413)
  const preflight=await call(path,env,{method:'OPTIONS'})
  assert.match(preflight.headers.get('access-control-allow-methods'),/POST/)
  for (const invalid of ['incorrect',null,{},1234]) {
    const res=await post(invalid)
    assert.equal(res.status,401)
    assert.match(res.headers.get('cache-control'),/no-store/)
    assert.doesNotMatch(await res.text(),/music-form|test-panel-only/)
  }
  const res=await post(env.METING_PASSWORD)
  assert.equal(res.status,200)
  assert.match(res.headers.get('cache-control'),/no-store/)
  const {panel}=await res.json()
  assert.match(panel,/id="music-form"/)
  assert.doesNotMatch(panel,/test-panel-only/)
})
test('both music APIs are public without unlocking and never include the page password', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({playlist:{tracks:[{id:88,name:'星空',ar:[{name:'甲'}],al:{name:'夜'}}]}}))
  for (const route of ['/api','/music']) {
    const res=await call(route+'?server=netease&type=playlist&id=1',{METING_PASSWORD:'test-panel-only',METING_TOKEN:'test-signature'})
    assert.equal(res.status,200)
    const data=await res.json()
    assert.equal(data[0].name,'星空')
    assert.doesNotMatch(JSON.stringify(data),/test-panel-only/)
  }
})
