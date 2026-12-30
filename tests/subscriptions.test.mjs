import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { compile } from '../scripts/build.mjs'
import { parseSource } from '../lib/source.js'
import { prepare, publish } from '../lib/change.js'

const sample = {bookSourceName:'书屋',bookSourceUrl:'https://books.example.org/',ruleSearch:{name:'h1'}}
const script = 'class Stories extends ComicSource {name="画册";key="demo";version="1.0";}'
test('catalog, both feeds and all downloadable source files agree', async () => {
  const {items,feeds,downloads} = await compile('.')
  for (const kind of ['novel','comic']) {
    const rows = items.filter(i=>i.kind===kind)
    const data = JSON.parse(downloads.get(feeds[kind]))
    assert.equal(rows.length,data.length)
    for (const [i, row] of rows.entries()) {
      const raw = await readFile(row.file)
      if (kind === 'novel') {
        assert.deepEqual(data[i],JSON.parse(raw))
        assert.equal(downloads.get(row.download),JSON.stringify(data[i],null,2)+'\n')
      } else {
        assert.deepEqual(downloads.get(row.download),raw)
        assert.match(data[i].fileName,/^scripts\/[a-f0-9]{24}\.js$/)
        assert.equal(data[i].key,row.key)
        assert.equal(data[i].version || '',row.version)
        const path = new URL(data[i].fileName,'https://example.org/project/comic/index.json').pathname
        assert.equal(path,'/project/' + row.download)
      }
    }
  }
})
test('source scripts are parsed, never run', () => {
  assert.equal(parseSource('comic', 'throw Error("no execution");' + script).key, 'demo')
  assert.throws(()=>parseSource('comic', 'export ' + script))
  assert.throws(()=>parseSource('comic', script.replace('ComicSource','Other')))
  assert.throws(()=>parseSource('comic', script.slice(0,-1)))
  assert.equal(parseSource('comic', script.replace('"demo"','"goda"')).key,'src_mxwtdno2')
})
test('reject malformed books, login headers, audio and credentials', () => {
  for(const input of [{},[sample],{...sample,bookSourceType:1},{...sample,ruleSearch:{}},
    {...sample,header:{Cookie:'sid=test'}},{...sample,bookSourceUrl:'https://person:pwd@books.example.org'}]){
    assert.throws(()=>parseSource('novel',JSON.stringify(input)))
  }
})
test('adding, replacing, duplicating and deleting source files changes the generated feeds', async t => {
  const base = await mkdtemp(join(process.cwd(),'.moesource-test-'))
  t.after(()=>rm(base,{recursive:true,force:true}))
  for(const name of ['novel','comic']) await mkdir(join(base,'sources',name),{recursive:true})
  const file = join(base,'sources/novel/书屋.json')
  await writeFile(file,JSON.stringify(sample))
  const comic = join(base,'sources/comic/test.js')
  await writeFile(comic,script)
  const first = await compile(base)
  assert.equal(first.items.length,2)
  const pretty = JSON.stringify(sample,null,2)+'\n'
  assert.equal(first.downloads.get(first.items[0].download),pretty)
  assert.equal(first.downloads.get(first.feeds.novel),JSON.stringify([sample],null,2)+'\n')
  await writeFile(file,pretty)
  const formatted = await compile(base)
  assert.equal(formatted.items[0].download,first.items[0].download)
  assert.notEqual(formatted.items[0].sha,first.items[0].sha)
  await writeFile(comic,script.replace('1.0','1.1'))
  await rm(file)
  const second = await compile(base)
  assert.equal(second.items.length,1)
  assert.notEqual(first.items[1].download,second.items[0].download)
  await writeFile(join(base,'sources/comic/another.js'),script)
  await assert.rejects(compile(base),/重复/)
})
test('web changes restrict file paths, preserve identity, check versions and include the old git SHA', async () => {
  const row = {kind:'comic', key:'demo', file:'sources/comic/demo.js', sha:'a'.repeat(40), version:'1.0'}
  const catalog = {items:[row]}
  const add = await prepare(catalog,null,'save',JSON.stringify(sample))
  assert.equal(add.method,'PUT')
  assert.equal(add.change.sha,undefined)
  assert.match(add.file,/^sources\/novel\/[a-f0-9]{20}.json$/)
  assert.equal(Buffer.from(add.change.content,'base64').toString(),JSON.stringify(sample,null,2)+'\n')
  await assert.rejects(prepare(catalog,null,'save',script),/已存在/)
  await assert.rejects(prepare(catalog,row,'save',script),/version/)
  await assert.rejects(prepare(catalog,row,'save',script.replace('demo','other')),/保留/)
  const put = await prepare(catalog,row,'save',script.replace('1.0','1.1'))
  assert.equal(put.change.sha,row.sha)
  const del = await prepare(catalog,row,'delete')
  assert.equal(del.method,'DELETE')
  assert.equal(del.change.sha,row.sha)
  assert.equal(del.change.content,undefined)
  row.file='sources/comic/../../config.js'
  await assert.rejects(prepare(catalog,row,'delete'),/路径/)
})
test('GitHub change conflicts are reported without disclosing the credential', async t => {
  const req = await prepare({items:[]},null,'save',script)
  const token = 'github_pat_testonly'
  t.mock.method(globalThis,'fetch',async (url,init) => {
    assert.match(url,/^https:\/\/api\.github\.com\/repos\/owner\/repo\/contents\/sources\/comic\//)
    assert.equal(init.method,'PUT')
    assert.equal(init.redirect,'error')
    assert.equal(init.body.includes(token),false)
    return new Response(null,{status:409})
  })
  await assert.rejects(publish('owner/repo',req,token),/文件已发生变化/)
})
