import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { parseSource } from '../lib/source.js'
import { buildVideoConfig, videoSources } from '../worker/video.js'
import bs58 from 'bs58'
import { panel } from '../worker/music/panel.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'dist')
const json = value => JSON.stringify(value, null, 2) + '\n'

export async function compile(base) {
  const items = [], downloads = new Map(), novel = [], comic = [], listen = []
  for (const kind of ['novel', 'comic', 'listen']) {
    const ext = kind === 'novel' ? '.json' : kind === 'listen' ? '.mjs' : '.js'
    const dir = 'sources/' + kind
    const seen = new Set()
    const entries = await readdir(join(base, dir), { withFileTypes: true }).catch(e => {
      if (kind === 'listen' && e.code === 'ENOENT') return []
      throw e
    })
    entries.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    for (const entry of entries) {
      if (entry.name === '.gitkeep') continue
      if (!entry.isFile() || !entry.name.endsWith(ext) || /[\x00-\x1f\\]/.test(entry.name))
        throw new Error(dir + ' 只能存放单个源文件 ' + ext + '，请检查 ' + entry.name)
      const file = dir + '/' + entry.name
      const bytes = await readFile(join(base, file))
      const text = new TextDecoder('utf-8', { fatal:true }).decode(bytes)
      let data
      try { data = parseSource(kind, text) } catch (e) { throw new Error(file + ' · ' + e.message) }
      const { key, name, version, sourceKey } = data
      if (seen.has(key)) throw new Error(file + ' 与另一个源标识重复')
      seen.add(key)
      const output = kind === 'novel' ? json(data.value) : bytes
      const hash = createHash('sha256').update(output).digest('hex').slice(0,24)
      const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
      const fileName = (kind === 'novel' ? 'rules/' : 'scripts/') + hash + ext
      const download = kind + '/' + fileName
      downloads.set(download, output)
      const meta = {}
      if (kind === 'listen') {
        meta.special = !!data.special
        meta.host = text.match(/(?:\bsite:|const origin\s*=)\s*['"]https?:\/\/([a-z0-9.-]+)/i)?.[1]
      }
      items.push({ kind, key, name, version, file, download, sha, sourceKey, ...meta })
      if (kind === 'novel') novel.push(data.value)
      else if (kind === 'listen') {
        if (entry.name !== key + '.mjs') throw Error(file + ' 文件名必须与 id 一致')
        listen.push({id:key,name,version,hot:data.hot,fileName,...(data.special && {special:true})})
      }
      else comic.push({ name, key, ...(version && {version}), fileName })
    }
    if (seen.size > 1000) throw new Error('同一类订阅不能超过 1000 项')
  }
  const feeds = {novel:'novel/index.json', comic:'comic/index.json'}
  feeds.listen = 'listen/index.json'
  listen.sort((a,b) => Number(!!a.special) - Number(!!b.special))
  downloads.set(feeds.listen, json(listen))
  downloads.set(feeds.novel, json(novel))
  downloads.set(feeds.comic, json(comic))
  for (const file of Object.values(feeds)) {
    if (Buffer.byteLength(downloads.get(file)) > 5_000_000) throw new Error(file + ' 超过 5 MB')
  }
  return { items, feeds, downloads }
}

export function buildVideoAssets(video) {
  const files = new Map()
  for (const source of videoSources) {
    const raw = JSON.stringify(buildVideoConfig(video,{source}))
    files.set(source+'.json',raw)
    files.set(source+'.txt',bs58.encode(new TextEncoder().encode(raw)))
  }
  return files
}

async function main() {
  const {items, feeds, downloads} = await compile(root)
  let repo = process.env.MOESOURCE_REPOSITORY || process.env.GITHUB_REPOSITORY
  if (!repo) {
    try {
      const origin = execFileSync('git', ['remote','get-url','origin'], {cwd:root, stdio:['ignore','pipe','ignore']}).toString().trim()
      repo = origin.match(/github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/i)?.[1]
    } catch { /* Static export without git. The public read-only site still works. */ }
  }
  if (!repo || !/^[\w-]+\/[\w.-]+$/.test(repo)) repo = ''
  let revision = process.env.GITHUB_SHA
  if (!revision) {
    try { revision = execFileSync('git', ['rev-parse','HEAD'], {cwd:root, stdio:['ignore','pipe','ignore']}).toString().trim() }
    catch { revision = 'local' }
  }
  const branch = 'main'
  await rm(out,{force:true, recursive:true})
  await mkdir(out,{recursive:true})
  for (const [file, content] of downloads) {
    await mkdir(join(out, dirname(file)),{recursive:true})
    await writeFile(join(out,file),content)
  }
  // A Worker deployment serves the UI and API at the same origin.
  const apiOrigin = process.env.MEDIA_API_ORIGIN ? new URL(process.env.MEDIA_API_ORIGIN).origin : ''
  const video = JSON.parse(await readFile(join(root,'sources/video.json'),'utf8'))
  await mkdir(join(out,'video'),{recursive:true})
  for (const [file, content] of buildVideoAssets(video)) {
    await writeFile(join(out,'video',file),content)
  }
  const pages = process.env.MOESOURCE_PAGES === 'true'
  const musicPanelHash = createHash('sha256').update(panel).digest('hex')
  await writeFile(join(out, 'catalog.json'), json({repo,branch,revision,feeds,items,apiOrigin,pages,musicPanelHash}))
  await cp(join(root, 'web'),out, { recursive:true, filter: p => basename(p) !== 'manage.js' })
  await build({ entryPoints: [join(root,'web/manage.js')], outfile:join(out,'manage.js'),
    bundle:true, format:'esm', platform:'browser', target:'es2022', minify:true })
  console.log('已生成订阅，小说 ' + items.filter(i => i.kind === 'novel').length + ' 个，漫画 ' + items.filter(i => i.kind === 'comic').length + ' 个，听书 ' + items.filter(i => i.kind === 'listen').length + ' 个')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
