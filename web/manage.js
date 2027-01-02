import { prepare, publish } from '../lib/change.js'

export function openManager(catalog, initial, listening = false) {
  const upload = listening ? '选择一个听书源 MJS' : '选择一个小说源 JSON 或漫画源 JS'
  if (window.top !== window.self || document.querySelector('.manager')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'manager'
  dialog.setAttribute('aria-labelledby','manage-title')
  dialog.innerHTML = '<header><h2 id="manage-title">管理源</h2><button type="button" aria-label="关闭" id="close-panel">×</button></header>' +
    '<section id="editor"><label>操作对象<select id="target"></select></label>' +
    '<div class="links"><span id="current"></span><a id="download-source" hidden>下载源文件</a><a id="github-file" target="_blank" rel="noreferrer">在 GitHub 管理 ↗</a></div>' +
    '<label>' + upload + '<input type="file" id="pick" accept="' + (listening ? '.mjs' : '.json,.js') + '"></label>' +
    '<div class="source-heading"><label for="content">源文件内容</label><button type="button" id="pretty">格式化 JSON</button></div>' +
    '<textarea id="content" wrap="soft" autocomplete="off" spellcheck="false" placeholder="上传文件或在这里粘贴内容"></textarea>' +
    '<p>文件会公开发布。请先移除账号、Cookie 和个人密钥。' + (listening ? '听书源会在 Worker 上运行，仅提交你信任并检查过的代码。' : '替换漫画源时请同步更新版本号。') + '</p>' +
    '<footer><button id="remove" class="danger">删除源</button><button class="primary" id="review">检查并预览</button></footer></section>' +
    '<section id="confirm" hidden><h3></h3><p id="file-path"></p><p id="details"></p>' +
    '<label>GitHub 细粒度令牌<input id="pat" type="password" autocomplete="off" placeholder="github_pat_…" spellcheck="false"></label>' +
    '<p>令牌仅用于本次向 GitHub 提交，关闭时清空。只需给这个仓库 Contents 读写权限。<a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">创建令牌 ↗</a></p>' +
    '<footer><button id="back">返回编辑</button><button class="primary" id="publish">确认提交</button></footer></section>' +
    '<section id="done" hidden><h3>已提交到仓库</h3><p>构建通过后，订阅会自动更新。届时请刷新页面查看。</p><div class="links"><a id="commit" target="_blank" rel="noreferrer">查看提交 ↗</a><a id="progress" target="_blank" rel="noreferrer">发布进度 ↗</a></div></section>' +
    '<p class="feedback" role="alert"></p>'
  const $ = q => dialog.querySelector(q)
  const input = $('#content'), target = $('#target'), feedback = $('.feedback'), pat = $('#pat')
  const base = 'https://github.com/' + catalog.repo
  const editor = $('#editor'), confirm = $('#confirm'), done = $('#done')
  target.add(new Option('添加新源', ''))
  catalog.items.forEach((item,index) => target.add(new Option((listening ? '听书 · ' : item.kind === 'novel' ? '小说 · ' : '漫画 · ') + item.name, String(index))))
  if (initial) target.value = String(catalog.items.indexOf(initial))
  let previous, pending, generation = 0, busy = false
  const show = page => {
    for (const section of [editor,confirm,done]) section.hidden = section !== page
    pat.value = ''
    feedback.textContent = ''
    dialog.scrollTop = 0
  }
  const error = e => {
    feedback.textContent = e instanceof TypeError ? '网络请求失败，请检查网络和仓库记录' : e.message
  }
  const format = (text,manual = false) => {
    if (!listening && (manual || (previous?.kind !== 'comic' && /^\s*[\[{]/.test(text)))) {
      try { return JSON.stringify(JSON.parse(text),null,2) + '\n' }
      catch { if (manual) feedback.textContent = '请检查 JSON 格式，原文已保留。' }
    }
    return text
  }
  $('#pretty').onclick = () => {
    feedback.textContent = ''
    input.value = format(input.value,true)
    input.scrollTop = 0
  }
  const updateFormatButton = () => {
    $('#pretty').hidden = listening || previous?.kind === 'comic' || (!previous && !!input.value.trim() && !/^\s*[\[{]/.test(input.value))
  }
  input.addEventListener('input',updateFormatButton)
  input.addEventListener('paste', () => requestAnimationFrame(() => {
    if (!input.isConnected || previous?.kind === 'comic') return
    const formatted = format(input.value)
    if (formatted !== input.value) input.value = formatted
  }))
  const load = async () => {
    const id = ++generation
    previous = catalog.items[target.value]
    feedback.textContent = ''
    input.value = ''
    updateFormatButton()
    input.placeholder = '上传文件或在这里粘贴内容'
    $('#pick').value = ''
    $('#current').textContent = previous ? previous.version || '已收录' : '每次添加一个源'
    $('#remove').hidden = !previous
    const download = $('#download-source')
    download.hidden = !listening || !previous
    if (!download.hidden) {
      download.href = './' + previous.download
      download.download = previous.file.split('/').pop()
    }
    $('#github-file').href = previous ? base + '/blob/main/' + previous.file.split('/').map(encodeURIComponent).join('/') : base + '/tree/main/sources'
    if (!previous) return
    input.placeholder = '正在读取当前版本…'
    try {
      const response = await fetch('./' + previous.download)
      if (!response.ok) throw new Error('当前版本读取失败，请刷新页面重试')
      const text = await response.text()
      if (generation === id && !input.value) input.value = format(text)
    } catch (e) { if (generation === id) error(e) }
    finally { if (generation === id) input.placeholder = '上传文件或在这里粘贴内容' }
  }
  target.onchange = load
  $('#pick').onchange = async event => {
    const file = event.target.files[0]
    if (!file) return
    const id = ++generation
    input.value = ''
    updateFormatButton()
    input.placeholder = '上传文件或在这里粘贴内容'
    feedback.textContent = ''
    if (file.size > 1500000 || !(listening ? /\.mjs$/i : /\.(js|json)$/i).test(file.name)) {
      feedback.textContent = '请选择 1.5 MB 以内的 ' + (listening ? '.mjs 文件' : '.js 或 .json 文件')
      return
    }
    try {
      const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      if (generation === id) {
        input.value = format(text)
        updateFormatButton()
      }
    } catch { feedback.textContent = '文件无法读取，请检查 UTF-8 编码' }
  }
  const preview = async op => {
    const id = ++generation
    try {
      const change = await prepare(catalog,previous,op,input.value,listening ? "listen" : undefined)
      if (generation !== id) return
      pending = change
      show(confirm)
      $('#confirm h3').textContent = pending.change.message
      $('#file-path').textContent = catalog.repo + ' / ' + pending.file
      $('#details').textContent = op === 'delete'
        ? '确认后将从 main 分支删除此文件，后续订阅中也会移除。已导入到客户端的副本不会自动删除。'
        : '将公开发布到 main 分支。' + [pending.row.key, pending.row.version].filter(Boolean).join(' · ')
      $('#publish').className = op === 'delete' ? 'danger' : 'primary'
      $('#publish').textContent = op === 'delete' ? '确认删除' : '确认提交'
      pat.focus()
    } catch (e) { error(e) }
  }
  $('#review').onclick = () => preview('save')
  $('#remove').onclick = () => preview('delete')
  $('#back').onclick = () => { show(editor); pending = undefined; input.focus() }
  $('#publish').onclick = async () => {
    if (busy || !pending) return
    const setBusy = value => {
      busy = value
      for (const el of [$('#publish'),$('#back'),$('#close-panel'),pat]) el.disabled = value
    }
    setBusy(true)
    feedback.textContent = '正在提交到 GitHub…'
    try {
      const task = publish(catalog.repo, pending, pat.value.trim())
      pat.value = ''
      const sha = await task
      $('#commit').href = base + '/commit/' + sha
      $('#progress').href = base + '/actions'
      show(done)
    } catch (e) { error(e) }
    finally { setBusy(false) }
  }
  $('#close-panel').onclick = () => dialog.close()
  dialog.oncancel = event => { if (busy) event.preventDefault() }
  dialog.onclose = () => { pat.value = ''; generation++; dialog.remove() }
  document.body.append(dialog)
  dialog.showModal()
  load()
}
