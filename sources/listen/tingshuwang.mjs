// 听书网 · 书目、分类、搜索、正序目录、公开章节
const origin = 'https://www.tingshuwang.cc'
const bookId = /^[a-z0-9_-]{1,180}$/i
const chapterId = /^\d{1,14}$/
const types = {
  xuanhuanwuxia: '玄幻武侠', dushiyanqing: '都市言情', kongbuxuanyi: '恐怖悬疑',
  wangyoujingji: '网游竞技', junshilishi: '军事历史', tuilixiaoshuo: '刑侦推理',
  zhichangshangzhan: '职场商战', lianzai: '连载', wanjie: '完本',
}

function clean(value, limit = 150) {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim().slice(0, limit) : ''
}

function bookInfo(html, id, title) {
  const img = html.match(/<img [^>]*src="([^"]+)"/)?.[1] || ''
  return { source: 'tingshuwang', id, title: clean(title),
    cover: img.startsWith('/d/file/') ? origin + img : img.replace(/^http:\/\//, 'https://'),
    author: clean(html.match(/class="author">[^<]*<a [^>]*>([^<]+)/)?.[1]),
    teller: clean(html.match(/class="(?:anchor|auchor)">[^<]*<a [^>]*>([^<]+)/)?.[1]) }
}

async function list(request, section, page, keyword) {
  if (!['hot', 'latest'].includes(section) && !Object.hasOwn(types, section)) throw Error('分类无效')
  if (!Number.isInteger(page) || page < 1 || page > 1000) throw Error('页码无效')
  if (keyword && /^(?:\.|\.\.)$|[/\\]/.test(keyword)) return { items: [], more: false }
  const folder = keyword ? '/so/' + encodeURIComponent(keyword) + '/' :
    '/book/' + (Object.hasOwn(types, section) ? section + '/' : '')
  const suffix = page > 1 ? 'index_' + page + '.html' : !keyword && section === 'hot' ? 'rank.html' : ''
  const html = await request(origin + folder + suffix)
  const wrapper = html.split('class="book-list-wrapper">')[1]?.split('class="main-right"')[0]
  if (!wrapper) throw Error('书目暂不可用')
  const items = []
  for (const card of wrapper.split('class="book-img"').slice(1, 61)) {
    const match = card.match(/href="\/book\/([\w-]+)\/"[^>]*title="([^"]+)"/)
    if (match && bookId.test(match[1])) items.push(bookInfo(card, match[1], match[2]))
  }
  // 人气榜的下一页实际指向时间榜，避免两份排序混在一起。
  const more = (!!keyword || section !== 'hot') && wrapper.includes('class="next"')
  return { items, more }
}

async function detail(request, id) {
  if (!bookId.test(id)) throw Error('书籍编号无效')
  const html = await request(origin + '/book/' + id + '/')
  const main = html.split('class="book-cover"')[1] || ''
  const book = bookInfo(main, id, main.match(/<h1>([^<]+)/)?.[1])
  const intro = clean(main.match(/class="book-desc-text">([\s\S]*?)<\/div>/)?.[1], 1800)
  const directory = main.split('class="book-chpater-list"')[1]?.split('</ul>')[0] || ''
  const chapters = []
  const seen = new Set()
  for (const match of directory.matchAll(/href="\/book\/([\w-]+)\/(\d+)\.html"[^>]*>([^<]+)<\/a>/g)) {
    if (match[1] !== id || !chapterId.test(match[2]) || seen.has(match[2])) continue
    seen.add(match[2])
    chapters.push({ id: match[2], title: clean(match[3]) })
  }
  if (!book.title || !chapters.length) throw Error('目录暂不可用')
  if (/class="on">倒序/.test(main)) chapters.reverse()
  chapters.forEach((row, i) => { row.number = i + 1 })
  return { book, intro, chapters, count: chapters.length, batch: 1, batches: 1 }
}

async function play(request, id, chapter) {
  if (!bookId.test(id) || !chapterId.test(chapter)) throw Error('章节无效')
  const html = await request(origin + '/book/' + id + '/' + chapter + '.html')
  const raw = html.match(/videourl\s*:\s*['"]([^'"]+)['"]/)?.[1]
  if (!raw || html.match(/chapterid\s*:\s*['"](\d+)['"]/)?.[1] !== chapter) throw Error('暂无公开播放地址')
  const url = new URL(raw, origin)
  if (url.origin !== origin || url.username || url.password ||
      !/^\/d\/file\/.+\.(mp3|m4a)$/i.test(url.pathname)) throw Error('播放地址已变更')
  return url.href
}

export default {
  version: '1.0.0',
  id: 'tingshuwang', name: '听书网', site: origin, hot: '热门排行',
  bookId, chapterId, types, list, detail, play,
}
