// WEBTOON 繁體中文（https://www.webtoons.com/zh-hant/）
//
// 列表、搜索、详情、章节目录都是服务端渲染的 HTML，直接解析即可：
//   - 正式连载 / 分类 / 排行 / 搜索：ul.webtoon_list > li a
//   - CANVAS 列表：a.challenge_item（同时带 .genre / .subj / .author）
//   - 详情页：#_listUl 一页只有 10 话，但点开任意一话的 viewer 页，
//     #topEpisodeList 里带全量章节链接，所以 loadInfo 只发 2 个请求就能拿到完整目录。
//   - viewer 页 #_imageList img._images 的真实图片在 data-url 上（src 常是占位图）；
//     首图 1tw_warning_v2.png 是站点的防盗版声明，直接过滤。
// 图片域名 webtoon-phinf.pstatic.net 不带 Referer 会返回 403，
// 因此 onImageLoad / onThumbnailLoad 统一补上 Referer（由 MoeBLog 代理签名转发）。

const BASE = 'https://www.webtoons.com'
const ROOT = BASE + '/zh-hant'
const REFERER = ROOT + '/'
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

// 全量列表（正式连载 / 分类 / 排行 / 每日）每页切片大小；搜索沿用站点的 30 条/页
const PAGE_SIZE = 60
const SEARCH_PAGE_SIZE = 30

// 站点分页很贵（爱情分类一页 1032 部，HTML ~880KB），切片后的解析结果短期缓存
const LIST_CACHE_TTL = 5 * 60 * 1000
const LIST_CACHE_MAX = 6
const listCache = new Map()

const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

const GENRES = [
  ['romance', '愛情'],
  ['fantasy', '奇幻冒險'],
  ['school', '校園'],
  ['adaptation', '影視化'],
  ['epub', '翻頁漫畫'],
  ['western_palace', '歐式宮廷'],
  ['local', '台灣原創作品'],
  ['martial_arts', '武俠'],
  ['bl_gl', 'LGBTQ+'],
  ['romance_m', '大人系'],
  ['drama', '劇情'],
  ['action', '動作'],
  ['thriller', '驚悚'],
  ['horror', '恐怖'],
  ['slice_of_life', '生活/日常'],
  ['comedy', '搞笑'],
  ['time_slip', '穿越/轉生'],
  ['city_office', '現代/職場'],
  ['mystery', '懸疑推理'],
  ['heartwarming', '療癒/萌系'],
  ['shonen', '少年'],
  ['eastern_palace', '古代宮廷'],
  ['web_novel', '小說'],
]

const WEEKDAYS = [
  ['monday', '週一'],
  ['tuesday', '週二'],
  ['wednesday', '週三'],
  ['thursday', '週四'],
  ['friday', '週五'],
  ['saturday', '週六'],
  ['sunday', '週日'],
]

const CANVAS_TABS = [
  ['ALL', '全部'],
  ['ROMANCE', '愛情'],
  ['DRAMA', '劇情'],
  ['SLICE_OF_LIFE', '生活/日常'],
  ['FANTASY', '奇幻冒險'],
  ['HEARTWARMING', '療癒/萌系'],
  ['THRILLER', '驚悚'],
  ['SF', '科幻'],
  ['ACTION', '動作'],
  ['SUPER_HERO', '超級英雄'],
  ['TIPTOON', '特別企劃/廣告'],
  ['COMEDY', '搞笑'],
  ['HORROR', '恐怖'],
  ['HISTORICAL', '古代/歷史'],
  ['SPORTS', '運動'],
  ['SUPERNATURAL', '超自然/怪奇'],
  ['SHORT_STORY', '短篇故事'],
  ['POST_APOCALYPTIC', '後末日'],
  ['ZOMBIES', '殭屍'],
  ['SCHOOL', '校園'],
  ['ANIMALS', '動物'],
  ['CRIME_MYSTERY', '懸疑/推理'],
  ['INSPIRATIONAL', '勵志'],
  ['ALL_AGES', '全年齡向'],
  ['ROMANTIC_FANTASY', '浪漫奇幻'],
  ['BL_GL', 'LGBTQ+'],
]

const RANK_TABS = [
  ['trending', '即時熱門'],
  ['popular', '人氣排行榜'],
  ['originals', '正式連載'],
  ['canvas', 'CANVAS'],
]

// 首页按标题匹配热门/更新两行，前两项分别命中更新与热门
const EXPLORE = [
  { title: '最新更新', url: ROOT + '/originals?sortOrder=UPDATE' },
  { title: '熱門排行', url: ROOT + '/ranking/popular' },
  { title: '即時熱門', url: ROOT + '/ranking/trending' },
  { title: '正式連載排行', url: ROOT + '/ranking/originals' },
  { title: 'CANVAS 排行', url: ROOT + '/ranking/canvas' },
]

function absUrl(u) {
  const s = String(u == null ? '' : u).trim()
  if (!s) return ''
  if (s.indexOf('//') === 0) return 'https:' + s
  if (/^https?:\/\//i.test(s)) return s
  return BASE + (s.charAt(0) === '/' ? s : '/' + s)
}

function cleanText(el) {
  if (!el) return ''
  return String(el.text == null ? '' : el.text)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanSummary(el) {
  if (!el) return ''
  return String(el.text == null ? '' : el.text)
    .replace(/\r/g, '')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((s) => s.replace(/[ \t]+/g, ' ').trim())
    .filter((s) => s.length > 0)
    .join('\n')
}

function metaContent(doc, selector) {
  const el = doc.querySelector(selector)
  if (!el) return ''
  return String(el.attributes.content || el.attributes.value || '').trim()
}

async function fetchDoc(url) {
  const res = await Network.get(url, Object.assign({ Referer: REFERER }, HEADERS))
  const body = res && res.body != null ? String(res.body) : ''
  if (!res || res.status !== 200) {
    throw new Error('WEBTOON 请求失败（' + (res ? res.status : '无响应') + '）：' + url)
  }
  if (body.length < 8000 && /停止响应|停止回應|无法显示此网页|無法顯示此網頁/.test(body)) {
    throw new Error('WEBTOON 当前出口被地区限制，请通过 MoeBLog 的 Cloudflare 代理访问')
  }
  return new HtmlDocument(body)
}

function episodeTitle(a) {
  const subj = a.querySelector('.subj')
  if (!subj) return cleanText(a.querySelector('.title')) || cleanText(a.querySelector('.tx')) || ''
  let t = cleanText(subj)
  const up = subj.querySelector('.tx_up')
  if (up) {
    const u = cleanText(up)
    if (u && t.length > u.length && t.slice(t.length - u.length) === u) {
      t = t.slice(0, t.length - u.length).trim()
    }
  }
  return t
}

function parseCardAnchor(a) {
  const href = absUrl(a.attributes.href)
  if (!href || !/[?&]title_no=\d+/.test(href)) return null
  const title = cleanText(a.querySelector('.title')) || cleanText(a.querySelector('.subj'))
  if (!title) return null

  const img = a.querySelector('img')
  const cover = img
    ? absUrl(img.attributes['data-url'] || img.attributes['data-src'] || img.attributes.src)
    : ''
  const author = cleanText(a.querySelector('.author'))
  const genre = cleanText(a.querySelector('.genre'))
  const sub = author || genre

  const tags = {}
  if (author) tags['作者'] = [author]
  if (genre) tags['分類'] = [genre]

  return new Comic({
    id: href,
    title: title,
    subtitle: sub,
    subTitle: sub,
    cover: cover,
    tags: tags,
    description: '',
  })
}

function parseCards(doc) {
  const out = []
  const seen = new Set()
  const nodes = doc.querySelectorAll('ul.webtoon_list > li a, a.challenge_item')
  for (const a of nodes) {
    const c = parseCardAnchor(a)
    if (!c || seen.has(c.id)) continue
    seen.add(c.id)
    out.push(c)
  }
  return out
}

function parseCount(doc) {
  const el = doc.querySelector('.series_count .number') || doc.querySelector('.series_count')
  if (!el) return 0
  const n = parseInt(String(el.text || '').replace(/[^\d]/g, ''), 10)
  return isNaN(n) ? 0 : n
}

function cacheGet(key) {
  const hit = listCache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > LIST_CACHE_TTL) {
    listCache.delete(key)
    return null
  }
  // 刷新 LRU 顺序
  listCache.delete(key)
  listCache.set(key, hit)
  return hit
}

function cacheSet(key, value) {
  listCache.set(key, value)
  while (listCache.size > LIST_CACHE_MAX) {
    const oldest = listCache.keys().next().value
    listCache.delete(oldest)
  }
}

async function loadPagedList(url, page, size) {
  const p = Math.max(1, Number(page) || 1)
  let entry = cacheGet(url)
  if (!entry) {
    const doc = await fetchDoc(url)
    let comics
    try {
      comics = parseCards(doc)
    } finally {
      doc.dispose()
    }
    entry = { at: Date.now(), comics: comics }
    cacheSet(url, entry)
  }
  const step = size || PAGE_SIZE
  const total = entry.comics.length
  const maxPage = Math.max(1, Math.ceil(total / step))
  const start = (p - 1) * step
  return {
    comics: entry.comics.slice(start, start + step),
    maxPage: maxPage,
  }
}

async function loadCanvasList(tab, page) {
  const url = ROOT + '/canvas/list?genreTab=' + encodeURIComponent(tab) + '&page=' + page
  const doc = await fetchDoc(url)
  let comics
  try {
    comics = parseCards(doc)
  } finally {
    doc.dispose()
  }
  // CANVAS 列表每页 20 条，没有总数；满页说明后面还有
  return {
    comics: comics,
    maxPage: comics.length >= 20 ? page + 1 : page,
  }
}

function normalizeComicId(id) {
  let s = String(id == null ? '' : id).trim()
  if (!s) throw new Error('无效的漫画 ID')
  if (s.indexOf('//') === 0) s = 'https:' + s
  if (!/^https?:\/\//i.test(s)) {
    if (s.charAt(0) === '/') s = BASE + s
    else s = 'https://' + s
  }
  s = s.replace(/#.*$/, '')
  return s
}

function normalizeEpisodeId(id) {
  let s = String(id == null ? '' : id).trim()
  if (!s) throw new Error('无效的章节 ID')
  if (s.indexOf('//') === 0) s = 'https:' + s
  if (!/^https?:\/\//i.test(s)) {
    if (s.charAt(0) === '/') s = BASE + s
    else s = 'https://' + s
  }
  return s
}

function parseDetail(id, doc) {
  const title =
    cleanText(doc.querySelector('.detail_header .subj')) ||
    cleanText(doc.querySelector('h1.subj')) ||
    cleanText(doc.querySelector('h3.subj')) ||
    metaContent(doc, 'meta[property="og:title"]') ||
    cleanText(doc.querySelector('title')) ||
    id

  const genre = cleanText(doc.querySelector('.detail_header .genre'))

  const metaAuthor = metaContent(doc, 'meta[property="com-linewebtoon:webtoon:author"]')
  let author = metaAuthor
  if (!author) {
    author = cleanText(doc.querySelector('.detail_header .author_area'))
      .replace(/作家資訊|作家资讯/g, '')
      .replace(/\.\.\.\s*$/, '')
      .replace(/\s*,\s*/g, ' / ')
      .trim()
  }
  const authors = author
    ? author
        .split(/\s*(?:\/|,|、)\s*/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    : []
  const authorText = authors.join(' / ')

  const coverImg = doc.querySelector('.detail_header .thmb img')
  const cover =
    (coverImg ? absUrl(coverImg.attributes.src) : '') ||
    metaContent(doc, 'meta[property="og:image"]') ||
    ''

  const summary = cleanSummary(doc.querySelector('.summary'))

  return {
    title: title,
    genre: genre,
    authors: authors,
    author: authorText,
    cover: cover,
    summary: summary,
  }
}

class WebtoonsSource extends ComicSource {
  name = 'WEBTOON 繁體中文'
  key = 'webtoons'
  version = '1.0.0'
  minAppVersion = '1.6.0'
  url = REFERER

  explore = EXPLORE.map((e) => ({
    title: e.title,
    type: 'multiPageComicList',
    load: async (page) => loadPagedList(e.url, page, PAGE_SIZE),
  }))

  category = {
    title: 'WEBTOON 分類',
    parts: [
      {
        name: '作品分類',
        type: 'fixed',
        categories: GENRES.map(([slug, label]) => ({
          label: label,
          target: {
            page: 'category',
            attributes: { category: 'genre', param: slug },
          },
        })),
      },
      {
        name: '正式連載',
        type: 'fixed',
        categories: WEEKDAYS.concat([['complete', '完結']]).map(([slug, label]) => ({
          label: label,
          target: {
            page: 'category',
            attributes: { category: 'day', param: slug },
          },
        })),
      },
      {
        name: '排行榜',
        type: 'fixed',
        categories: RANK_TABS.map(([slug, label]) => ({
          label: label,
          target: {
            page: 'category',
            attributes: { category: 'rank', param: slug },
          },
        })),
      },
      {
        name: 'CANVAS',
        type: 'fixed',
        categories: CANVAS_TABS.map(([tab, label]) => ({
          label: label,
          target: {
            page: 'category',
            attributes: { category: 'canvas', param: tab },
          },
        })),
      },
    ],
    enableRankingPage: false,
  }

  categoryComics = {
    optionList: [
      {
        label: '排序',
        options: ['*MANA-人氣排序', 'LIKEIT-愛心排序', 'UPDATE-最近更新'],
        showWhen: ['genre'],
      },
    ],

    load: async (category, param, options, page) => {
      const p = Math.max(1, Number(page) || 1)

      if (category === 'genre') {
        const slug = String(param == null ? '' : param).replace(/[^a-zA-Z0-9_]/g, '')
        if (!slug) throw new Error('缺少分类参数')
        const rawOrder = String((options && options[0]) || 'MANA')
        const order = rawOrder === 'LIKEIT' || rawOrder === 'UPDATE' ? rawOrder : 'MANA'
        return loadPagedList(ROOT + '/genres/' + slug + '?sortOrder=' + order, p, PAGE_SIZE)
      }

      if (category === 'day') {
        const day = String(param == null ? '' : param).toLowerCase()
        let valid = day === 'complete'
        for (const [slug] of WEEKDAYS) {
          if (slug === day) valid = true
        }
        if (!valid) throw new Error('无效的连载日期')
        return loadPagedList(ROOT + '/originals/' + day, p, PAGE_SIZE)
      }

      if (category === 'rank') {
        const tab = String(param == null ? '' : param).toLowerCase()
        let valid = false
        for (const [slug] of RANK_TABS) {
          if (slug === tab) valid = true
        }
        if (!valid) throw new Error('无效的排行榜')
        return loadPagedList(ROOT + '/ranking/' + tab, p, PAGE_SIZE)
      }

      if (category === 'canvas') {
        const cleaned = String(param == null ? 'ALL' : param)
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, '')
        let tab = cleaned || 'ALL'
        let valid = false
        for (const [slug] of CANVAS_TABS) {
          if (slug === tab) valid = true
        }
        if (!valid) tab = 'ALL'
        return loadCanvasList(tab, p)
      }

      throw new Error('未知的分类：' + category)
    },
  }

  search = {
    optionList: [
      {
        label: '范围',
        type: 'select',
        options: ['*all-全部', 'originals-正式連載', 'canvas-CANVAS'],
        default: null,
      },
    ],

    load: async (keyword, options, page) => {
      const kw = String(keyword == null ? '' : keyword).trim()
      if (!kw) return { comics: [], maxPage: 0 }
      const p = Math.max(1, Number(page) || 1)
      const rawScope = String((options && options[0]) || 'all')
      const scope = rawScope === 'originals' || rawScope === 'canvas' ? rawScope : 'all'
      const enc = encodeURIComponent(kw)

      if (scope !== 'all') {
        const doc = await fetchDoc(
          ROOT + '/search/' + scope + '?keyword=' + enc + '&page=' + p,
        )
        try {
          const comics = parseCards(doc)
          const total = parseCount(doc)
          const maxPage =
            total > 0
              ? Math.ceil(total / SEARCH_PAGE_SIZE)
              : comics.length >= SEARCH_PAGE_SIZE
                ? p + 1
                : p
          return { comics: comics, maxPage: maxPage }
        } finally {
          doc.dispose()
        }
      }

      // 站点的混合搜索页每页只有 20 出头且不显示总数，这里分别取正式连载与 CANVAS 合并
      const [origDoc, canvasDoc] = await Promise.all([
        fetchDoc(ROOT + '/search/originals?keyword=' + enc + '&page=' + p),
        fetchDoc(ROOT + '/search/canvas?keyword=' + enc + '&page=' + p),
      ])
      try {
        const a = parseCards(origDoc)
        const b = parseCards(canvasDoc)
        const totalOrig = parseCount(origDoc)
        const totalCanvas = parseCount(canvasDoc)
        const pagesOrig = totalOrig > 0 ? Math.ceil(totalOrig / SEARCH_PAGE_SIZE) : 0
        const pagesCanvas = totalCanvas > 0 ? Math.ceil(totalCanvas / SEARCH_PAGE_SIZE) : 0
        const pages = Math.max(pagesOrig, pagesCanvas)

        const merged = []
        const seen = new Set()
        for (const c of a.concat(b)) {
          if (!c || seen.has(c.id)) continue
          seen.add(c.id)
          merged.push(c)
        }

        let maxPage = pages
        if (maxPage === 0) {
          maxPage = Math.max(a.length, b.length) >= SEARCH_PAGE_SIZE ? p + 1 : p
        }
        return { comics: merged, maxPage: maxPage }
      } finally {
        origDoc.dispose()
        canvasDoc.dispose()
      }
    },

    enableTagsSuggestions: false,
  }

  comic = {
    loadInfo: async (id) => {
      const comicUrl = normalizeComicId(id)
      const doc = await fetchDoc(comicUrl)

      let info
      let firstEpUrl = ''
      const fallbackChapters = {}
      try {
        info = parseDetail(comicUrl, doc)
        // 详情页里的章节是最新 → 最早（每页 10 话），作为 viewer 页拿不到完整目录时的兜底
        const recent = []
        const seen = new Set()
        const links = doc.querySelectorAll('#_listUl a.detail_list_link')
        for (const a of links) {
          const href = absUrl(a.attributes.href)
          if (!href || href.indexOf('episode_no=') < 0) continue
          if (seen.has(href)) continue
          seen.add(href)
          if (!firstEpUrl) firstEpUrl = href
          recent.push([href, episodeTitle(a)])
        }
        recent.reverse()
        for (const [href, title] of recent) fallbackChapters[href] = title || '章节'
      } finally {
        doc.dispose()
      }

      let chapters = null
      if (firstEpUrl) {
        try {
          const vdoc = await fetchDoc(firstEpUrl)
          try {
            const map = {}
            const seen = new Set()
            let n = 0
            const links = vdoc.querySelectorAll('#topEpisodeList a')
            for (const a of links) {
              const href = absUrl(a.attributes.href)
              if (!href || href.indexOf('episode_no=') < 0) continue
              if (seen.has(href)) continue
              seen.add(href)
              n += 1
              const title = episodeTitle(a)
              map[href] = title || '第 ' + n + ' 話'
            }
            if (n > 0) chapters = map
          } finally {
            vdoc.dispose()
          }
        } catch (e) {
          chapters = null
        }
      }
      if (!chapters) chapters = fallbackChapters

      const tags = {}
      if (info.authors.length) tags['作者'] = info.authors
      if (info.genre) tags['分類'] = [info.genre]

      return new ComicDetails({
        id: comicUrl,
        title: info.title,
        subtitle: info.author,
        subTitle: info.author,
        cover: info.cover,
        description: info.summary,
        tags: tags,
        chapters: chapters,
        url: comicUrl,
      })
    },

    loadEp: async (comicId, epId) => {
      const url = normalizeEpisodeId(epId)
      const doc = await fetchDoc(url)
      try {
        const nodes = doc.querySelectorAll('#_imageList img._images')
        const images = []
        const seen = new Set()
        for (const im of nodes) {
          const attrs = im.attributes
          let u = attrs['data-url'] || attrs['data-src'] || attrs.src || ''
          u = absUrl(u)
          if (!u || u.indexOf('data:') === 0) continue
          // src 上的占位图和站点的防盗版声明图都不算正文
          if (u.indexOf('bg_transparency') >= 0) continue
          if (u.indexOf('1tw_warning') >= 0) continue
          if (seen.has(u)) continue
          seen.add(u)
          images.push(u)
        }
        if (!images.length) {
          throw new Error('这一话没有解析到图片（可能需要登录、付费或受地区限制）')
        }
        return { images: images }
      } finally {
        doc.dispose()
      }
    },

    onImageLoad: (url, comicId, epId) => ({
      headers: { Referer: REFERER },
    }),

    onThumbnailLoad: (url) => ({
      headers: { Referer: REFERER },
    }),

    link: {
      domains: ['www.webtoons.com', 'webtoons.com'],
      linkToId: (url) => {
        const s = String(url == null ? '' : url).trim()
        if (!/[?&]title_no=\d+/.test(s)) return null
        return normalizeComicId(s)
      },
    },
  }

  get imageHeaders() {
    return { Referer: REFERER }
  }
}
