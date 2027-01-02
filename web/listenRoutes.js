const el = id=>document.getElementById('listen-'+id)
const routes = {direct:'直连',smart:'智能分流',proxy:'代理'}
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

export function mountListenRoutes(catalog) {
  const base=new URL('/listen/index.json',catalog.apiOrigin)
  const mode=el('mode'), token=el('token'), sign=el('sign'), tip=el('tip')
  const link=el('feed').querySelector('a'), copy=el('feed').querySelector('.copy')
  const overrides=new Map()
  let revision=0
  el('routing').hidden=false
  function issue(params,probeId) {
    const headers={Authorization:'Bearer '+token.value.trim()}
    if (probeId) headers['X-Listen-Probe']=probeId
    return read(base.origin+'/api/listen/routes?'+params,{method:'POST',headers})
  }
  function update() {
    revision++
    const params=new URLSearchParams({mode:mode.value})
    let auth=false
    for (const [id,select] of overrides) {
      const route=select.value || mode.value
      if(route!=='direct') auth=true
      if(route!==mode.value) params.set(route,[params.get(route),id].filter(Boolean).join(','))
    }
    copy.disabled=auth
    sign.hidden=!auth
    sign.disabled=false
    if (auth) {
      link.removeAttribute('href')
      link.textContent='生成后可复制订阅地址'
      tip.textContent='智能分流遇到播放失败会自动换线。请确认 '+base.host+' 是自己的服务，再填写 ACCESS_TOKEN。'
    } else {
      link.href=link.textContent=base.href
      tip.textContent='默认直连，悦听吧和部分 M4A 保留必要转发。'
    }
    return params
  }
  sign.onclick=async()=>{
    const params=update(), current=revision
    if(!token.value.trim()){tip.textContent='请填写代理令牌';return}
    sign.disabled=true
    try {
      const {url}=await issue(params)
      if (revision!==current) return
      const signed=new URL(url)
      if(signed.origin!==base.origin || signed.pathname!==base.pathname || !signed.searchParams.has('sig')) throw Error('订阅生成失败')
      link.href=link.textContent=signed.href
      copy.disabled=false
      tip.textContent='订阅已生成，请勿公开。修改线路后请重新生成并在博客后台检查更新。'
    } catch(e) { if(revision===current) tip.textContent=e.message }
    finally { if(revision===current) sign.disabled=false }
  }
  for(const {key,name} of catalog.items.filter(item=>item.kind==='listen')) {
    const line=document.createElement('div')
    line.className='route-line'
    const title=document.createElement('div'), result=document.createElement('small')
    title.textContent=name
    title.append(result)
    const select=document.createElement('select')
    select.setAttribute('aria-label',name+'线路')
    const button=document.createElement('button')
    button.textContent='检测'
    const fixed=key==='yueting'
    if (fixed) {
      select.add(new Option('固定转发',''))
      select.disabled=true
    } else {
      select.add(new Option('跟随订阅',''))
      for (const [id,text] of Object.entries(routes)) select.add(new Option(text,id))
      overrides.set(key,select)
      select.onchange=update
    }
    button.onclick=async()=>{
      button.disabled=true
      result.textContent='正在检测…'
      try {
        const api=base.origin+'/api/listen/'+key+'/'
        const {items}=await read(api+'list')
        if (!items?.length) throw Error('暂无专辑')
        const id=encodeURIComponent(items[0].id)
        const {chapters}=await read(api+'book/'+id)
        if (!chapters?.length) throw Error('暂无音轨')
        const url=api+'play/'+id+'/'+encodeURIComponent(chapters[0].id)
        const ticket=!fixed && token.value.trim() && (await issue('mode=proxy',key)).ticket
        const [direct,proxy]=await Promise.all([probe(url),ticket && probe(url+'?relay='+ticket)])
        result.textContent=(fixed?'转发 ':'默认 ')+direct+(proxy?' · 代理 '+proxy:'')
      } catch(e) { result.textContent=e.message }
      finally { button.disabled=false }
    }
    line.append(title,select,button)
    el('lines').append(line)
  }
  mode.onchange=token.oninput=update
  update()
}
