// ASMR MOON · 只读两个公开音声目录，每个有音频的文件夹作为一张专辑。
const api = 'https://asmrmoon.com/api/fs/'
const types = { zh: '中文音声', jk: '日韩音声' }
const bookId = /^(zh|jk)_[\w-]{1,177}$/
const chapterId = /^(f_[\w-]{1,178}|h_[a-f0-9]{64})$/
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const safe = part => !!part && !/[/\\\x00-\x1f]/.test(part) && part !== '.' && part !== '..'
const audio = name => safe(name) && /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(name)

function encode(text) {
  return btoa(String.fromCharCode(...encoder.encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decode(key) {
  const bytes = atob(key.replaceAll('-', '+').replaceAll('_', '/'))
  const text = decoder.decode(Uint8Array.from(bytes, c => c.charCodeAt(0)))
  if (encode(text) !== key) throw Error('无效的名称')
  return text
}

async function read(request, op, params) {
  const result = JSON.parse(await request(api + op, params))
  if (result.code !== 200 || !result.data) throw Error('该目录或音轨暂未公开')
  return result.data
}

function album(lang, folder) {
  const parts = folder.split('/')
  if (!parts.every(safe) || folder.length > 135) return
  const id = lang + '_' + encode(folder)
  if (!bookId.test(id)) return
  return { source: 'asmrmoon', id, title: parts.join(' · '), author: types[lang], teller: parts[0], cover: '' }
}

function directory(id) {
  const lang = bookId.exec(id)?.[1]
  if (!lang) throw Error('专辑编号无效')
  const folder = decode(id.slice(3))
  const book = album(lang, folder)
  if (!book || book.id !== id) throw Error('专辑目录无效')
  return { book, path: '/' + types[lang] + '/' + folder }
}

async function collections(request, lang, section, page, keyword) {
  const parent = '/' + types[lang]
  const per_page = 500
  // 直接查公开文件索引，跳过只有播放清单、图片或说明文件的目录。
  const keywords = keyword || (section === 'hot' ? '.mp3' : '')
  const data = await read(request, 'search', { parent, keywords, scope: 2, page, per_page })
  const found = new Map()
  for (const row of data.content || []) {
    if (row.is_dir || !audio(row.name) || !row.parent?.startsWith(parent + '/')) continue
    const folder = row.parent.slice(parent.length + 1)
    if (found.has(folder)) continue
    const book = album(lang, folder)
    if (book) found.set(folder, book)
  }
  let dates
  if (section === 'latest' && !keyword && found.size) {
    const dirs = await read(request, 'list', { path: parent, page: 1, per_page })
    dates = new Map(dirs.content?.filter(r => r.is_dir).map(r => [r.name, Date.parse(r.modified)]))
  }
  const entries = Array.from(found.values(), book => ({ book, time: dates?.get(book.teller) || 0 }))
  return { entries, more: data.total > page * per_page }
}

async function list(request, section, page, keyword) {
  const langs = !keyword && Object.hasOwn(types, section) ? [section] : Object.keys(types)
  const groups = await Promise.allSettled(langs.map(lang => collections(request, lang, section, page, keyword)))
  const available = groups.filter(g => g.status === 'fulfilled').map(g => g.value)
  if (!available.length) throw groups[0].reason
  const rows = available.flatMap(g => g.entries)
  if (section === 'latest') rows.sort((a, b) => b.time - a.time)
  return { items: rows.map(r => r.book), more: available.some(g => g.more) }
}

// 常规文件名可直接定位。超长名称用固定标识，避免目录顺序变化导致续听错位。
async function trackKey(name) {
  const key = 'f_' + encode(name)
  if (chapterId.test(key)) return key
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(name))
  return 'h_' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}

async function files(request, path) {
  const names = new Set()
  for (let page = 1; page <= 4; page++) {
    const data = await read(request, 'list', { path, page, per_page: 500 })
    for (const row of data.content || []) {
      if (!row.is_dir && audio(row.name) && row.path === path + '/' + row.name) names.add(row.name)
    }
    if (!data.has_more) break
  }
  return [...names]
}

async function detail(request, id) {
  const { book, path } = directory(id)
  const names = await files(request, path)
  const chapters = await Promise.all(names.map(async (name, i) => ({
    id: await trackKey(name), number: i + 1, title: name.slice(0, 480),
  })))
  return { book, intro: '', count: chapters.length, chapters, batch: 1, batches: 1 }
}

async function play(request, id, chapter) {
  const { path } = directory(id)
  if (!chapterId.test(chapter)) throw Error('音轨编号无效')
  let name
  if (chapter.startsWith('f_')) name = decode(chapter.slice(2))
  else {
    for (const entry of await files(request, path)) {
      if (await trackKey(entry) === chapter) { name = entry; break }
    }
  }
  if (!audio(name)) throw Error('无效的音轨')
  const target = path + '/' + name
  const file = await read(request, 'get', { path: target })
  if (file.is_dir || file.path !== target || !file.raw_url) throw Error('音轨暂不可用')
  const url = new URL(file.raw_url)
  if (!['https://mooncdn.asmrmoon.com', 'https://cdn.asmrmoon.com'].includes(url.origin) ||
      url.username || url.password) throw Error('音频地址已变更')
  return url.href
}

export default {
  version: '1.0.0',
  id: 'asmrmoon', name: 'ASMR MOON（18+）', site: 'https://asmrmoon.com/',
  hot: 'MP3 合集', special: true, bookId, chapterId, types, list, detail, play,
}
