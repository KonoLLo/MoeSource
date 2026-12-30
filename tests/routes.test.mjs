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
  for(const path of ['/proxy?url=https://example.org/','/?url=https://example.org/','/tv?format=proxy','/?format=1','/video/index.json?format=3']){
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
