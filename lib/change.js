import { parseSource, validateChange } from './source.js'

const encodePath = path => path.split('/').map(encodeURIComponent).join('/')
const bytes = text => new TextEncoder().encode(text)

export async function prepare(catalog, previous, operation, text, requestedKind) {
  const { items } = catalog
  if (operation !== 'save' && operation !== 'delete') throw new Error('不支持该操作')
  if (previous && !items.includes(previous)) throw new Error('请刷新清单后重试')
  if (operation === 'delete' && !previous) throw new Error('请选择要删除的源')
  let file = previous?.file
  let next
  if (operation === 'save') {
    const kind = previous?.kind ?? (requestedKind === 'listen' ? 'listen' : /^[\s\ufeff]*[\[{]/.test(text) ? 'novel' : 'comic')
    next = parseSource(kind, text)
    validateChange(items, previous, next)
    if (!file) {
      const digest = await crypto.subtle.digest('SHA-256', bytes(next.key))
      const id = Array.from(new Uint8Array(digest).slice(0,10), n=>n.toString(16).padStart(2,'0')).join('')
      file = kind === 'listen' ? 'sources/listen/' + next.key + '.mjs' : 'sources/' + kind + '/' + id + (kind === 'novel' ? '.json' : '.js')
    }
  }
  const row = next || previous
  if (!/^sources\/(?:listen\/[a-z][a-z0-9_-]{0,39}\.mjs|comic\/[^/\\]+\.js|novel\/[^/\\]+\.json)$/.test(file) ||
      !file.startsWith('sources/' + row.kind + '/') || /[\x00-\x1f]/.test(file)) throw new Error('文件路径无效')
  const label = !next ? '删除' : previous ? '更新' : '新增'
  const message = label + (row.kind === 'comic' ? '漫画源' : row.kind === 'listen' ? '听书源' : '小说源') + '「' + row.name + '」'
  const change = { branch:'main', message }
  if (previous) {
    if (!/^[\da-f]{40}$/.test(previous.sha)) throw new Error('原文件信息不完整')
    change.sha = previous.sha
  }
  if (next) {
    const data = bytes(next.kind === 'novel' ? JSON.stringify(next.value, null, 2) + '\n' : text)
    let raw = ''
    for (let i=0; i<data.length; i+=16384) raw += String.fromCharCode(...data.subarray(i,i+16384))
    change.content = btoa(raw)
  }
  return { file, row, change, method: next ? 'PUT' : 'DELETE' }
}

export async function publish(repo, request, token) {
  if (!/^[A-Za-z0-9-]+\/[\w.-]+$/.test(repo)) throw new Error('仓库名称无效')
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) throw new Error('请使用仅授权本仓库的 GitHub 细粒度令牌')
  const response = await fetch('https://api.github.com/repos/' + repo + '/contents/' + encodePath(request.file), {
    method:request.method, redirect:'error', credentials:'omit', referrerPolicy:'no-referrer',
    headers:{Authorization:'Bearer ' + token, Accept:'application/vnd.github+json','Content-Type':'application/json'},
    body:JSON.stringify(request.change),
  })
  if ([409,422].includes(response.status)) throw new Error('文件已发生变化或提交被拒绝。请检查仓库最新版本后重试')
  if ([401,403,404].includes(response.status)) throw new Error('请确认令牌未过期、有仓库内容写入权限，且文件仍然存在')
  if (!response.ok) throw new Error('GitHub 提交失败（' + response.status + '），请核对仓库记录')
  return (await response.json()).commit.sha
}
