// 听友听书 · 书单、分类、搜索、整本目录、公开章节
const origin = 'https://tingyouba.com/listening-api/'
const bookId = /^[1-9]\d{0,14}$/
const sectionId = /^\d{1,5}$/
const json = async (request, path, body) => JSON.parse(await request(origin + path, body))

function clean(value, limit = 150) {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim().slice(0, limit) : ''
}

function album(row) {
  const cover = /^https:\/\//i.test(row.cover_url) ? row.cover_url : ''
  return { source: 'tingyou', id: String(row.id), title: clean(row.title), cover,
    author: clean(row.author), teller: clean(row.teller) }
}

async function types(request) {
  const data = await json(request, 'filters')
  return Object.fromEntries(data.categories.flatMap(group =>
    group.types.filter(t => sectionId.test(String(t.id))).map(t => [String(t.id), clean(t.name)])))
}

async function list(request, section, page, keyword) {
  const data = keyword ? await json(request, 'search', { keyword, page }) :
    await json(request, sectionId.test(section) ? 'category?type=' + section + '&sort=popular&page=' + page
      : 'rank?section=' + (section === 'latest' ? 'latest' : 'hot') + '&page=' + page)
  const rows = data.items || data.results || data.data
  if (!Array.isArray(rows)) throw Error('书目暂不可用')
  const items = rows.slice(0, 60).map(album).filter(b => b.title && bookId.test(b.id))
  return { items, more: !!data.has_more || Number(data.pages) > page }
}

async function detail(request, id) {
  if (!bookId.test(id)) throw Error('书籍编号无效')
  const [info, dir] = await Promise.all([json(request, 'album/' + id), json(request, 'chapters/' + id)])
  if (String(info.id) !== id || !info.title || !Array.isArray(dir.chapters)) throw Error('目录暂不可用')
  const chapters = dir.chapters.filter(row => Number.isSafeInteger(row.index) && row.index > 0)
    .map(row => ({ id: String(row.index), number: row.index, title: clean(row.title) || '第 ' + row.index + ' 章' }))
    .sort((a, b) => a.number - b.number)
  return { book: album(info), intro: clean(info.synopsis || info.intro || info.description, 1800),
    count: chapters.length, chapters, batch: 1, batches: 1 }
}

async function play(request, id, chapter) {
  if (!bookId.test(id) || !bookId.test(chapter)) throw Error('章节无效')
  const result = await json(request, 'play', { album_id: id, chapter_idx: Number(chapter) })
  const url = new URL(result.play_url)
  if (url.protocol !== 'https:' || !/(^|\.)fdhtbz\.cn$/i.test(url.hostname) ||
      url.username || url.password || url.port) throw Error('暂无公开播放地址')
  return url.href
}

export default {
  version: '1.0.0',
  id: 'tingyou', name: '听友听书', site: 'https://tingyouba.com/listening',
  hot: '热门排行', bookId, chapterId: bookId, sectionId, types, list, detail, play,
}
