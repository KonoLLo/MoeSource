const el = id=>document.getElementById('listen-'+id)

async function read(url,init={}) {
  const res=await fetch(url,{...init,signal:AbortSignal.timeout(18000),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
  if (!res.ok) throw Error(res.status===403?'代理令牌无效':res.status===503?'请先在 Worker 设置 ACCESS_TOKEN':'服务请求失败，请确认 Worker 已更新')
  return res.json()
}

// 用浏览器本身加载元数据，避免用 fetch 跨域失败来判断音频能否播放。
function probe(url) {
  return new Promise(resolve=>{
    const audio=new Audio()
    const start=performance.now()
    const timer=setTimeout(()=>finish('超时'),10000)
    function finish(result) {
      clearTimeout(timer)
      audio.onloadedmetadata=audio.onerror=null
      audio.removeAttribute('src')
      audio.load()
      resolve(result)
    }
    audio.onloadedmetadata=()=>finish(Math.round(performance.now()-start)+' ms')
    audio.onerror=()=>finish('不可用')
    audio.preload='metadata'
    audio.src=url
  })
}

export function mountListenRoutes(catalog,copyAddress) {
  const origin=catalog.apiOrigin
  const mode=el('mode'), scope=el('scope'), token=el('token'), batch=el('batch')
  const output=el('url'), copy=el('copy'), tip=el('tip'), message=el('message')
  const rows=[]
  const selected=()=>rows.filter(row=>scope.value==='all' || row.special===(scope.value==='special'))
  const base=origin && new URL('/listen/index.json',origin)
  const settings='listen-lines:'+origin
  let saved={}
  try { saved=JSON.parse(localStorage.getItem(settings)||'{}') || {} } catch {}
  let revision=0
  function issue(params,probeId) {
    const headers={Authorization:'Bearer '+token.value.trim()}
    if (probeId) headers['X-Listen-Probe']=probeId
    return read(base.origin+'/api/listen/routes?'+params,{method:'POST',headers})
  }
  function update() {
    revision++
    message.textContent=''
    const list=selected()
    el('count').textContent=list.length+' 个'
    const params=new URLSearchParams()
    if(scope.value!=='all') params.set('scope',scope.value)
    const smart=mode.value==='smart'
    const auth=mode.value!=='direct' && list.some(row=>!row.fixed && (!smart || row.select.value!=='direct'))
    if(auth) params.set('mode',mode.value)
    for(const row of rows) {
      row.line.hidden=!list.includes(row)
      if(row.fixed) continue
      row.select.options[0].textContent='自动 · '+(mode.value==='proxy'||(smart&&row.prefer)?'代理':'直连')
      if(row.line.hidden || !smart || !auth) continue
      const key=row.select.value || (row.prefer?'prefer':'')
      if(key) params.set(key,[params.get(key),row.key].filter(Boolean).join(','))
    }
    copy.disabled=!origin || !list.length || (auth && !token.value.trim())
    const url=origin && new URL(base)
    if(url) url.search=params.toString()
    output.textContent=url?url.href:'请先连接自己的 Worker'
    tip.textContent=auth?'复制时自动生成授权链接，请勿公开。请确认 '+(base?.host||'当前地址')+' 是自己的服务。':'默认线路无需填写令牌。'
    return {params,auth}
  }
  copy.onclick=async()=>{
    const {params,auth}=update(), current=revision
    if(!auth) return copyAddress(output,'听书订阅地址')
    copy.disabled=true
    try {
      const {url}=await issue(params)
      if (revision!==current) return
      const signed=new URL(url)
      if(signed.origin!==base.origin || signed.pathname!==base.pathname || !signed.searchParams.has('sig')) throw Error('订阅生成失败')
      output.textContent=signed.href
      await copyAddress(output,'听书订阅地址')
    } catch(e) { if(revision===current) message.textContent=e.message }
    finally { if(revision===current) copy.disabled=false }
  }
  function stat(line,label) {
    const cell=document.createElement('div'), head=document.createElement('small'), value=document.createElement('span')
    head.textContent=label
    cell.append(head,value)
    line.append(cell)
    return text=>{
      value.textContent=text
      value.classList.toggle('v-ok',text.endsWith(' ms'))
    }
  }
  async function detect(row) {
    const {key,direct,proxy,fixed}=row
    const both=!!token.value.trim()
    direct(fixed?'不支持':'检测中…')
    proxy(fixed||both?'检测中…':'未填令牌')
    try {
      const api=base.origin+'/api/listen/'+key+'/'
      const {items}=await read(api+'list')
      if (!items?.length) throw Error('暂无专辑')
      const id=encodeURIComponent(items[0].id)
      const {chapters}=await read(api+'book/'+id)
      if (!chapters?.length) throw Error('暂无音轨')
      const url=api+'play/'+id+'/'+encodeURIComponent(chapters[0].id)
      if(fixed) { proxy(await probe(url)); return }
      const [a,b]=await Promise.all([
        probe(url),
        both ? issue('mode=proxy',key).then(({ticket})=>probe(url+'?relay='+ticket)).catch(()=> '授权失败') : '未填令牌'
      ])
      direct(a)
      proxy(b)
      if(a.endsWith(' ms') || b.endsWith(' ms')) row.prefer=!a.endsWith(' ms')
    } catch {
      if(!fixed) direct('目录不可用')
      if(fixed||both) proxy('目录不可用')
    }
  }
  async function check(queue) {
    const controls=Array.from(el('routing').querySelectorAll('button:enabled,input:enabled,select:enabled'))
    controls.forEach(c=>c.disabled=true)
    batch.textContent='检测中…'
    async function run() { while(queue.length) await detect(queue.shift()) }
    try { await Promise.all([run(),run()]) }
    finally {
      controls.forEach(c=>c.disabled=false)
      batch.textContent='检测当前列表'
      update()
    }
  }
  for(const item of catalog.items.filter(i=>i.kind==='listen').sort((a,b)=>Number(a.special)-Number(b.special))) {
    const {key,name,host}=item
    const line=document.createElement('article'),meta=document.createElement('div')
    const title=document.createElement('strong'),domain=document.createElement('small')
    title.textContent=name
    domain.textContent=host || key
    meta.append(title,domain)
    line.append(meta)
    const direct=stat(line,'直连'),proxy=stat(line,'代理')
    const select=document.createElement('select'),button=document.createElement('button')
    const fixed=key==='yueting'
    const row={key,line,direct,proxy,select,fixed,special:!!item.special}
    rows.push(row)
    select.setAttribute('aria-label',name+'智能分流策略')
    select.add(new Option(fixed?'固定转发':'自动',''))
    select.disabled=fixed
    if(!fixed) {
      select.add(new Option('指定直连','direct'))
      select.add(new Option('指定代理','proxy'))
      if(['direct','proxy'].includes(saved[key])) select.value=saved[key]
      select.onchange=()=>{
        mode.value='smart'
        try { localStorage.setItem(settings,JSON.stringify(Object.fromEntries(rows.map(r=>[r.key,r.select.value])))) } catch {}
        update()
      }
    }
    direct(fixed?'不支持':'未检测')
    proxy('未检测')
    button.textContent='检测'
    button.disabled=!origin
    button.onclick=()=>check([row])
    line.append(select,button)
    el('lines').append(line)
  }
  batch.disabled=token.disabled=!origin
  batch.onclick=()=>check(selected())
  mode.onchange=scope.onchange=token.oninput=update
  update()
}
