// No credentials or returned videos are persisted. Only route decisions stay on this device.
const settingsKey = 'moesource-routes-v1'
const formats = ['0','1','2','3']
const initial = () => {
  try { return new Map(JSON.parse(localStorage.getItem(settingsKey) || '[]')) }
  catch { return new Map() }
}
const label = (tag,text) => {
  const e=document.createElement(tag)
  e.textContent=text
  return e
}

export async function mountVideo(root,catalog) {
  const response = await fetch('./video/index.json',{cache:'no-cache'})
  if (!response.ok) throw new Error('获取清单失败')
  const {api_site} = await response.json()
  const all = Object.entries(api_site)
  const origin = catalog.apiOrigin && new URL(catalog.apiOrigin).origin
  const routes = initial()
  const results = new Map()
  root.innerHTML =
    '<h1>视频订阅</h1><div class="video-config"><h2>生成订阅地址</h2>' +
    '<div class="video-fields">' +
    '<label>订阅范围<select id="v-source"><option value="jin18">普通源</option><option value="jingjian">精简版</option><option value="full">完整版</option></select></label>' +
    '<label>连接方式<select id="v-route"><option value="direct">直连</option><option value="smart">智能分流</option><option value="proxy">全部代理</option></select></label>' +
    '<label>输出格式<select id="v-format"><option value="json">JSON</option><option value="text">Base58</option></select></label>' +
    '<label>代理令牌<input id="v-token" placeholder="直连无需填写" type="password" autocomplete="off" spellcheck="false"></label></div>' +
    '<div class="video-output"><code id="v-url"></code><button id="v-copy">复制订阅地址</button></div>' +
    '<p id="v-help"></p><p id="v-message" role="status"></p></div>' +
    '<div class="video-tools"><h2>源可用性 <small id="v-count"></small></h2><button id="v-batch">检测当前列表</button></div>' +
    '<p class="v-desc">按需检查接口返回的影片列表。填入令牌后会同时测试代理，智能分流只为直连失败且代理可用的源启用转发。</p>' +
    '<div id="v-list"></div><p class="v-desc">浏览器跨域限制可能影响直连结果。检测结果仅反映接口响应，实际播放还要看影片地址。<a href="https://github.com/' +
    (catalog.repo || 'KonoLLo/MoeSource') + '/blob/main/sources/video.json" target="_blank" rel="noreferrer">在 GitHub 管理视频源 ↗</a></p>'
  const field = id => root.querySelector('#v-'+id)
  if (!origin) {
    field('token').disabled = true
    field('token').placeholder = '请先连接 Worker'
  }
  const selected = () => all.filter(([,site])=>{
    const source = field('source').value
    return source === 'full' || (!site._comment && (source !== 'jin18' || !site.name.startsWith('🔞')))
  })
  const proxyFor = key => {
    const route = routes.get(key)
    return route === 'proxy' || (route !== 'direct' && route?.preferProxy === true)
  }
  const secret = () => field('token').value.trim()
  const setNotice = msg => { field('message').textContent = msg }
  const update = () => {
    setNotice('')
    const source = field('source').value
    const mode = field('route').value
    const via = selected().filter(([key])=>proxyFor(key)).map(([key])=>key)
    const needsProxy = mode === 'proxy' || (mode === 'smart' && via.length>0)
    if (needsProxy && !origin) {
      field('copy').disabled = true
      field('url').textContent = '请先连接自己的 Worker'
      field('help').textContent = '公开直连订阅可以直接使用。'
      return ''
    }
    const text = field('format').value === 'text'
    const format = formats[(needsProxy?1:0) + (text?2:0)]
    const file = (source === 'full' ? 'index' : source) + (text ? '.txt' : '.json')
    const url = new URL(needsProxy ? origin+'/tv' : './video/'+file,location.href)
    if (needsProxy) {
      const params = new URLSearchParams({source,format})
      if (mode === 'smart') { params.set('mode','smart'); params.set('via',via.join(',')) }
      params.set('token','PRIVATE')
      url.search = params
    }
    field('url').textContent = url.href.replace(/token=PRIVATE$/,'token=••••••')
    field('copy').disabled = needsProxy && !secret()
    const smartNote = mode==='smart' ? '当前选中 ' + via.length + ' 个代理源。' : ''
    field('help').textContent = smartNote + (needsProxy
      ? '复制的链接含代理令牌，请仅在自己的客户端使用。'
      : '公开链接可直接导入客户端。')
    if (needsProxy) url.searchParams.set('token',secret())
    return url.href
  }
  const choose = (key, value) => {
    if (value) routes.set(key,value)
    else routes.delete(key)
    try { localStorage.setItem(settingsKey,JSON.stringify([...routes])) } catch {}
    update()
  }
  async function probe(api,useProxy) {
    const start = performance.now()
    const endpoint = new URL(api)
    endpoint.searchParams.set('ac','list')
    endpoint.searchParams.set('pg','1')
    const url = useProxy ? origin+'/proxy?url='+encodeURIComponent(endpoint.href) : endpoint.href
    try {
      const r = await fetch(url,{headers:useProxy ? {Authorization:'Bearer '+secret()} : {},
        credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)})
      if(!r.ok) return {label:r.status===401 && useProxy ? '令牌无效' : 'HTTP '+r.status}
      const raw = await r.text()
      let count
      try { count = JSON.parse(raw.trim().replace(/^\uFEFF/,'')).list?.length }
      catch { count = /<video[\s>]/i.test(raw) ? 1 : 0 }
      if (!count) return {label:'无有效列表'}
      return {ok:true,label: Math.round(performance.now()-start)+' ms'}
    } catch (e) {
      return {label:e.name === 'TimeoutError' ? '超时' : useProxy ? '请求失败' : '网络或跨域'}
    }
  }
  let running=false
  const check = async entries => {
    if (running) return
    running=true
    const controls = root.querySelectorAll('#v-source,#v-token,#v-batch,#v-list button,#v-list select')
    controls.forEach(el=>{el.disabled=true})
    field('batch').textContent = '检测中…'
    try {
      const queue = entries.slice()
      async function step() {
        while(queue.length) {
          const [key,site] = queue.shift()
          const row = rows.get(key)
          row.direct.textContent='检测中…'
          row.proxy.textContent=secret()?'检测中…':'未填令牌'
          const [direct,proxy] = await Promise.all([probe(site.api,false),secret() ? probe(site.api,true) : null])
          results.set(key,{direct,proxy})
          if(typeof routes.get(key)!=='string' && (direct.ok || proxy?.ok))
            choose(key,{preferProxy:!direct.ok && !!proxy?.ok})
          refreshRow(key)
        }
      }
      await Promise.all([step(),step()])
    } finally {
      running=false
      controls.forEach(el=>{el.disabled=false})
      field('token').disabled = !origin
      field('batch').textContent = '检测当前列表'
    }
  }
  const rows = new Map()
  function refreshRow(key) {
    const row = rows.get(key)
    for(const k of ['direct','proxy']) {
      const value=results.get(key)?.[k]
      row[k].textContent=value?.label || (k==='proxy' && results.has(key) ? '未填令牌' : '未检测')
      row[k].classList.toggle('v-ok',!!value?.ok)
    }
    row.select.options[0].textContent = routes.get(key)?.preferProxy ? '自动 · 代理' : '自动 · 直连'
  }
  const render = () => {
    const entries=selected()
    field('count').textContent=entries.length+' 个'
    rows.clear()
    field('list').replaceChildren(...entries.map(([key,site])=>{
      const item=label('article','')
      const meta=label('div','')
      meta.append(label('strong',site.name),label('small',new URL(site.api).hostname))
      const direct=label('span',''),proxy=label('span','')
      const select=label('select','')
      select.setAttribute('aria-label',site.name+' 智能分流策略')
      select.add(new Option('自动',''))
      select.add(new Option('指定直连','direct'))
      select.add(new Option('指定代理','proxy'))
      select.value=typeof routes.get(key)==='string'?routes.get(key):''
      select.onchange=()=>{
        const tests=results.get(key)
        choose(key,select.value || (tests && {preferProxy:!tests.direct.ok && !!tests.proxy?.ok}))
        field('route').value='smart'
        refreshRow(key)
        update()
      }
      const button=label('button','检测')
      button.onclick=()=>check([[key,site]])
      const stat = (title,e) => {
        const info=label('div','')
        info.append(label('small',title),e)
        return info
      }
      item.append(meta,stat('直连',direct),stat('代理',proxy),select,button)
      rows.set(key,{select,direct,proxy})
      refreshRow(key)
      return item
    }))
    update()
  }
  field('source').onchange=render
  field('route').onchange=field('format').onchange=field('token').oninput=update
  field('batch').onclick=()=>check(selected())
  field('copy').onclick=async()=>{
    const value=update()
    try { await navigator.clipboard.writeText(value); setNotice('订阅地址已复制') }
    catch { window.prompt('请复制订阅地址，含令牌的链接请勿外发',value) }
  }
  render()
}
