import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { parseSource } from '../lib/source.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'dist')
const json = value => JSON.stringify(value, null, 2) + '\n'

export async function compile(base) {
  const items = [], downloads = new Map(), novel = [], comic = []
  for (const kind of ['novel', 'comic']) {
    const ext = kind === 'novel' ? '.json' : '.js'
    const dir = 'sources/' + kind
    const seen = new Set()
    const entries = await readdir(join(base, dir), { withFileTypes: true })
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
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0,24)
      const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
      const fileName = (kind === 'novel' ? 'rules/' : 'scripts/') + hash + ext
      const download = kind + '/' + fileName
      downloads.set(download, bytes)
      items.push({ kind, key, name, version, file, download, sha, sourceKey })
      if (kind === 'novel') novel.push(data.value)
      else comic.push({ name, key, ...(version && {version}), fileName })
    }
    if (seen.size > 1000) throw new Error('同一类订阅不能超过 1000 项')
  }
  const feeds = {novel:'novel/index.json', comic:'comic/index.json'}
  downloads.set(feeds.novel, JSON.stringify(novel) + '\n')
  downloads.set(feeds.comic, json(comic))
  for (const file of Object.values(feeds)) {
    if (Buffer.byteLength(downloads.get(file)) > 5_000_000) throw new Error(file + ' 超过 5 MB')
  }
  return { items, feeds, downloads }
}

async function main() {
  const {items, feeds, downloads} = await compile(root)
  const repo = process.env.GITHUB_REPOSITORY || 'KonoLLo/MoeMedia-API'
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
  await writeFile(join(out, 'catalog.json'), json({repo,branch,revision,feeds,items}))
  await cp(join(root, 'web'),out, { recursive:true, filter: p => basename(p) !== 'manage.js' })
  await build({ entryPoints: [join(root,'web/manage.js')], outfile:join(out,'manage.js'),
    bundle:true, format:'esm', platform:'browser', target:'es2022', minify:true })
  console.log('已生成订阅，小说 ' + items.filter(i => i.kind === 'novel').length + ' 个，漫画 ' + items.filter(i => i.kind === 'comic').length + ' 个')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
