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

async function entries(request, path) {
  const rows = []
  for (let page = 1; page <= 10; page++) {
    const { content, total } = await read(request, 'list', { path, page, per_page:500 })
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

async function tracks(request, id) {
  if (!bookId.test(id)) throw Error('专辑编号无效')
  const raw = atob(id.slice(3).replaceAll('-','+').replaceAll('_','/'))
  const book = album(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c => c.charCodeAt(0))))
  if (book?.id !== id) throw Error('专辑目录无效')
  const path = root + '/' + book.title
  const rows = await entries(request, path)
  const names = [...new Set(rows.filter(row => !row.is_dir && audio(row.name)).map(row => row.name))]
  const chapters = await Promise.all(names.map(async (name,i) => {
    const hash = await crypto.subtle.digest('SHA-256',encoder.encode(name))
    const key = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('')
    return { id:'a_' + key, number:i+1, title:name }
  }))
  return { book, chapters, path }
}

async function detail(request, id) {
  const { book, chapters } = await tracks(request,id)
  return { book, intro:'', count:chapters.length, chapters, batch:1, batches:1 }
}

async function play(request, id, chapter) {
  if (!chapterId.test(chapter)) throw Error('音轨编号无效')
  const { path, chapters } = await tracks(request,id)
  const track = chapters.find(row => row.id === chapter)
  if (!track) throw Error('音轨不存在')
  const file = await read(request,'get',{ path:path + '/' + track.title })
  if (file.is_dir || file.name !== track.title || !file.raw_url) throw Error('音轨暂不可用')
  const url = new URL(file.raw_url)
  if (url.origin !== 'https://asmr.121231234.xyz' || url.username || url.password) throw Error('音频地址已变更')
  return url.href
}

export default {
  version:'1.0.0',
  id:'asmrgay', name:'ASMR Gay · 中文音声（18+）', site:'https://www.asmrgay.com/asmr/中文音声',
  hot:'中文音声', special:true, bookId, chapterId, types, list, detail, play,
}
