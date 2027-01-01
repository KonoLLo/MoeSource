// 悦听吧 · 原站仅提供 HTTP，封面与音频由宿主按固定地址转发
const origin = 'http://www.yuetingba.cn'
const bookId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const types = { 1: '玄幻', 2: '历史', 3: '武侠', 4: '都市', 5: '科幻', 6: '名著', 7: '女频', 8: '社科', a: '评书' }
const batchSize = 200
const coverPath = /^\/myfiles\/host\/listen\/\d{4}\/\d{1,2}\/\d{1,2}\/[\w-]+\.(?:webp|png|jpe?g)$/i

function clean(value, limit = 150) {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim().slice(0, limit) : ''
}

function cover(html) {
  const path = html.match(/<img\b[^>]*\bsrc=["'](?:http:\/\/www\.yuetingba\.cn)?(\/myfiles\/host\/listen\/[^"']+)["']/i)?.[1]
  return path && coverPath.test(path) ? origin + path : ''
}

async function list(request, section, page, keyword) {
  if (!['hot', 'latest'].includes(section) && !Object.hasOwn(types, section)) throw Error('分类无效')
  const path = keyword ? '/search?type=1&name=' + encodeURIComponent(keyword) + '&pageIndex=' + page
    : (section === 'latest' || section === 'hot' ? '/top/' + (section === 'hot' ? 'recommend' : 'latest') : '/book/' + section) + '/' + page
  const html = await request(origin + path)
  const items = []
  for (const card of html.split('class="box-list-item-img"').slice(1, 61)) {
    const title = card.match(/class="box-list-item-text-title">\s*<a [^>]*href="\/book\/detail\/([\da-f-]+)\/\d+"[^>]*>([^<]+)/i)
    if (!title || !bookId.test(title[1])) continue
    items.push({ source: 'yueting', id: title[1], title: clean(title[2]), cover: cover(card),
      author: clean(card.match(/href="\/search\?type=2[^"]*"[^>]*>([^<]+)/)?.[1]),
      teller: clean(card.match(/href="\/search\?type=3[^"]*"[^>]*>([^<]+)/)?.[1]) })
  }
  if (!items.length && !html.includes('悦听吧')) throw Error('书目暂不可用')
  return { items, more: /<a [^>]*>\s*下一页\s*<\/a>/.test(html) }
}

async function detail(request, id, batch = 1) {
  if (!bookId.test(id) || !Number.isInteger(batch) || batch < 1 || batch > 500) throw Error('目录参数无效')
  const start = (batch - 1) * batchSize
  const html = await request(origin + '/book/detail/' + id + '/' + start)
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]
  let info
  try { info = JSON.parse(json || '{}') } catch { info = {} }
  const book = { source: 'yueting', id, cover: cover(html),
    title: clean(info.name || html.match(/class="book-detail-title">([^<]+)/)?.[1]),
    author: clean(info.author?.name), teller: clean(info.audio?.byArtist) }
  const chapters = []
  for (const match of html.matchAll(/<a [^>]*href="\/book\/ting\/([a-f\d-]+)"[^>]*>\s*([^<]+)<\/a>/gi)) {
    const title = clean(match[2])
    if (title && bookId.test(match[1])) chapters.push({ id: match[1], number: start + chapters.length + 1, title })
  }
  if (!book.title || !chapters.length) throw Error('目录暂不可用')
  const count = Math.max(Number(info.numberOfPages) || 0, chapters.at(-1).number)
  return { book, intro: clean(info.description, 1800), chapters, count, batch, batches: Math.ceil(count / batchSize) }
}

async function play(request, id, chapter) {
  if (!bookId.test(id) || !bookId.test(chapter)) throw Error('章节无效')
  const raw = (await request(origin + '/api/app/docs-listen/' + chapter + '/audio-url')).trim()
  const url = new URL(raw.startsWith('"') ? JSON.parse(raw) : raw)
  if (url.origin !== 'http://60.168.76.185:35662' || url.username || url.password ||
      !/^\/myfiles\/host\/listen\/booksdir\/[\w%-]+\/[\w%-]+\.mp3$/i.test(url.pathname)) throw Error('播放地址已变更')
  return url.href
}

export default {
  version: '1.0.0',
  id: 'yueting', name: '悦听吧', site: origin, hot: '编辑推荐',
  bookId, chapterId: bookId, batchSize, types, list, detail, play,
  coverOrigin: origin, coverPath, audioOrigin: 'http://60.168.76.185:35662',
}
