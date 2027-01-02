// 仅访问公开的中文音声目录。每个一级文件夹对应一张专辑。
const root = '/asmr/中文音声'
const types = { zh:'中文音声' }
const bookId = /^zh_[\w-]{1,177}$/
const chapterId = /^a_[a-f0-9]{64}$/
const safe = name => typeof name === 'string' && !!name && !/[/\\\x00-\x1f]/.test(name) && name !== '.' && name !== '..'
const audio = name => safe(name) && /\.(mp3|wav|ogg|opus|flac|m4a|aac)$/i.test(name)
const encoder = new TextEncoder()

async function read(request, op, params) {
  const result = JSON.parse(await request('https://www.asmrgay.com/api/fs/' + op, params))
  if (result.code !== 200 || !result.data) throw Error('音声目录暂不可用')
  return result.data
}

async function entries(request, path, nested = false) {
  const rows = []
  for (let page = 1; page <= 10; page++) {
    const params = nested ? { parent:path, keywords:'', scope:2 } : { path }
    const { content, total } = await read(request, nested ? 'search' : 'list', { ...params, page, per_page:500 })
    if (!content?.length) break
    rows.push(...content)
    if (rows.length >= total || total == null) break
  }
  return rows
}

function album(name) {
  if (!safe(name) || name.length > 135) return
  const id = 'zh_' + btoa(String.fromCharCode(...encoder.encode(name))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  if (bookId.test(id)) return { id, source:'asmrgay', title:name, author:'中文音声', teller:name, cover:'' }
}

async function list(request, section, page, keyword = '') {
  const term = keyword.trim().toLowerCase()
  const rows = (await entries(request, root)).filter(row => row.is_dir && safe(row.name) && row.name.toLowerCase().includes(term))
  if (section === 'latest') rows.sort((a,b) => Date.parse(b.modified) - Date.parse(a.modified))
  const books = rows.map(row => album(row.name)).filter(Boolean)
  const end = page * 36
  return { items:books.slice(end - 36,end), more:books.length > end }
}

function directory(id) {
  if (!bookId.test(id)) throw Error('专辑编号无效')
  const raw = atob(id.slice(3).replaceAll('-','+').replaceAll('_','/'))
  const book = album(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c => c.charCodeAt(0))))
  if (book?.id !== id) throw Error('专辑目录无效')
  return { book, path:root + '/' + book.title }
}

// 同一实例连续播放时复用目录，不保存带签名的音频地址。
const recent = new Map()
const order = new Intl.Collator('zh', { numeric:true })
async function tracks(request, id) {
  const { book, path } = directory(id)
  const rows = await entries(request, path)
  const names = new Set(rows.filter(row => !row.is_dir && audio(row.name)).map(row => row.name))
  // 一级音轨保留原顺序及编号。使用站点索引一次查多层目录，避免按作品逐个回源。
  if (rows.some(row => row.is_dir && safe(row.name))) {
    const prefix = path + '/'
    const folders = new Set(rows.filter(row => row.is_dir).map(row => row.name))
    let files
    try { files = await entries(request, path, true) }
    catch (error) {
      if (!names.size) throw error
      files = []
    }
    const nested = []
    for (const row of files) {
      if (row.is_dir || !audio(row.name) || typeof row.parent !== 'string' || !row.parent.startsWith(prefix)) continue
      const dirs = row.parent.slice(prefix.length).split('/')
      if (!folders.has(dirs[0]) || !dirs.every(safe)) continue
      nested.push([...dirs, row.name].join('/'))
    }
    for (const name of nested.sort(order.compare)) names.add(name)
  }
  const paths = new Map()
  const chapters = await Promise.all([...names].map(async (name,i) => {
    const hash = await crypto.subtle.digest('SHA-256',encoder.encode(name))
    const key = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('')
    const track = 'a_' + key
    paths.set(track, name)
    const parts = name.split('/')
    const file = parts.pop()
    if (/^(mp3|wav|ogg|opus|flac|m4a|aac)$/i.test(parts.at(-1))) parts.pop()
    return { id:track, number:i+1, title:[file,...parts.reverse()].join(' · ') }
  }))
  if (recent.size >= 4) recent.delete(recent.keys().next().value)
  recent.set(id,{ paths, until:Date.now()+900000 })
  return { book, chapters, paths }
}

async function detail(request, id) {
  const { book, chapters } = await tracks(request,id)
  return { book, intro:'', count:chapters.length, chapters, batch:1, batches:1 }
}

async function play(request, id, chapter) {
  if (!chapterId.test(chapter)) throw Error('音轨编号无效')
  const { path } = directory(id)
  const cached = recent.get(id)
  let track = cached?.until > Date.now() && cached.paths.get(chapter)
  if (!track) track = (await tracks(request,id)).paths.get(chapter)
  if (!track) throw Error('音轨不存在')
  const file = await read(request,'get',{ path:path + '/' + track })
  if (file.is_dir || file.name !== track.split('/').at(-1) || !file.raw_url) throw Error('音轨暂不可用')
  const url = new URL(file.raw_url)
  if (url.origin !== 'https://asmr.121231234.xyz' || url.username || url.password) throw Error('音频地址已变更')
  return url.href
}

export default {
  version:'1.0.1',
  id:'asmrgay', name:'ASMR Gay · 中文音声（18+）', site:'https://www.asmrgay.com/asmr/中文音声',
  hot:'中文音声', special:true, bookId, chapterId, types, list, detail, play,
}
