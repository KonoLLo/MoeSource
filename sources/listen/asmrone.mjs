// ASMR.ONE · 以作品为专辑，保留原站音轨顺序与子目录。
const api = 'https://api.asmr.one/api/'
const bookId = /^[1-9]\d{0,14}$/
const chapterId = /^\d{1,16}$/
const types = { release: '新作发售', rated: '高评分', subtitled: '原站有字幕' }
const json = async (request, path) => JSON.parse(await request(api + path))
const clean = value => typeof value === 'string' ? value.trim().slice(0, 400) : ''

function album(row) {
  return {
    source: 'asmrone', id: String(row.id), title: clean(row.title),
    cover: row.mainCoverUrl || row.thumbnailCoverUrl || '',
    author: clean(row.circle?.name || row.name),
    teller: clean(row.vas?.map(v => v.name).filter(Boolean).join('、')),
  }
}

async function list(request, section, page, keyword) {
  const term = keyword?.trim()
  if (term === '.' || term === '..') return { items: [], more: false }
  const path = term ? 'search/' + encodeURIComponent(term) : 'works'
  const order = { latest: 'create_date', release: 'release', rated: 'rate_average_2dp' }[section] || 'dl_count'
  const params = new URLSearchParams({ order, sort: 'desc', page, subtitle: section === 'subtitled' ? 1 : 0 })
  const { works, pagination } = await json(request, path + '?' + params)
  if (!Array.isArray(works)) throw Error('作品列表暂不可用')
  const items = works.map(album).filter(item => bookId.test(item.id) && item.title)
  return { items, more: page * pagination.pageSize < pagination.totalCount }
}

function audioUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password &&
        /^(raw|fast)\.kiko-play-niptan\.one$/.test(url.hostname) &&
        url.pathname.startsWith('/media/stream/')) return url.href
  } catch { /* 无公开音频 */ }
}

// 同一作品的目录、播放和字幕共用公开文件索引，不缓存音频或跨请求共享流。
const recent = new Map()
async function tracks(request, id) {
  if (!bookId.test(id)) throw Error('作品编号无效')
  const cached = recent.get(id)
  if (cached?.until > Date.now()) return cached.files
  const files = new Map()
  function walk(rows, folder = '') {
    const subtitles = new Map()
    for (const row of rows) {
      if (row.type !== 'text' || !/\.(vtt|lrc)$/i.test(row.title) || row.size > 262144) continue
      const key = row.hash?.split('/')
      if (key?.length !== 2 || key[0] !== id || !chapterId.test(key[1])) continue
      if (row.mediaStreamUrl === api + 'media/stream/' + row.hash)
        subtitles.set(row.title, row.mediaStreamUrl)
    }
    for (const row of rows) {
      if (row.type === 'folder' && Array.isArray(row.children)) {
        walk(row.children, folder + clean(row.title) + ' / ')
      } else if (row.type === 'audio' && row.hash?.startsWith(id + '/')) {
        const key = row.hash.slice(id.length + 1)
        const href = audioUrl(row.mediaStreamUrl) || audioUrl(row.streamLowQualityUrl)
        const stem = row.title.replace(/\.[^.]+$/, '')
        const subtitle = subtitles.get(row.title + '.vtt') || subtitles.get(row.title + '.lrc') ||
          subtitles.get(stem + '.vtt') || subtitles.get(stem + '.lrc')
        if (chapterId.test(key) && href) files.set(key, { href, title: clean(folder + row.title), subtitle })
      }
    }
  }
  walk(await json(request, 'tracks/' + id))
  if (files.size && files.size <= 500) {
    if (recent.size >= 12) recent.delete(recent.keys().next().value)
    recent.set(id, { files, until: Date.now() + 120000 })
  }
  return files
}

async function detail(request, id) {
  if (!bookId.test(id)) throw Error('作品编号无效')
  const [info, files] = await Promise.all([json(request, 'work/' + id), tracks(request, id)])
  const book = album(info)
  if (book.id !== id || !book.title || !files.size) throw Error('暂无公开音轨')
  const chapters = Array.from(files, ([id, file], i) => ({
    id, number: i + 1, title: file.title || '音轨 ' + (i + 1), hasLyrics: !!file.subtitle,
  }))
  const intro = [info.release, info.tags?.map(t => t.name).filter(Boolean).join(' · ')].filter(Boolean).join('\n')
  return { book, intro, count: chapters.length, chapters, batch: 1, batches: 1 }
}

async function play(request, id, chapter) {
  const file = (await tracks(request, id)).get(chapter)
  if (!file) throw Error('未找到公开音轨')
  return file.href
}

async function lyrics(request, id, chapter) {
  const file = (await tracks(request, id)).get(chapter)
  if (!file?.subtitle) throw Error('本音轨没有配套字幕')
  return request(file.subtitle)
}

export default {
  version: '1.0.0',
  id: 'asmrone', name: 'ASMR.ONE（18+）', site: 'https://www.asmr.one/works',
  hot: '下载排行', special: true, bookId, chapterId, types, list, detail, play, lyrics,
}
