import { parser } from '@lezer/javascript'

const strictParser = parser.configure({ strict: true })
const ruleFields = ['ruleSearch', 'ruleExplore', 'ruleBookInfo', 'ruleToc', 'ruleContent']
const object = v => v && typeof v === 'object' && !Array.isArray(v)
const string = v => typeof v === 'string' ? v.trim() : ''
const size = text => new TextEncoder().encode(text).length

// A MoeBLog installation can assign a different id when a script is uploaded.
// Keep those links stable, even if the file is renamed or its version changes.
const installed = new Map([
  ['goda', ['src_mxwtdno2', 'goda']],
  ['rumanhua2', ['src_mxxbad1x', '如漫画']],
  ['copy_manga', ['src_my5suabi', '拷贝漫画']],
  ['zerobyw33', ['src_mxxb91wm', 'Zero漫画']],
  ['webtoons', ['src_mxppih5c', 'webtoons']],
  ['jm', ['src_my5sui8q', '禁漫天堂']],
])

function novel(text) {
  let value
  try { value = JSON.parse(text) } catch { throw new Error('JSON 格式错误') }
  if (!object(value)) throw new Error('每个文件只放一个小说源对象，不能上传整个合集')
  const name = string(value.bookSourceName)
  const key = string(value.bookSourceUrl)
  let url
  try { url = new URL(key) } catch { throw new Error('缺少有效的 bookSourceUrl') }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !url.hostname.includes('.') || key.length > 2048)
    throw new Error('书源地址需要可公开访问的 HTTP(S) 地址')
  if (Number(value.bookSourceType) === 1) throw new Error('暂不支持听书源')
  if (!ruleFields.some(k => object(value[k]) && Object.keys(value[k]).length))
    throw new Error('没有找到阅读规则')
  if (ruleFields.some(k => value[k] != null && !object(value[k]) && !(Array.isArray(value[k]) && !value[k].length)))
    throw new Error('阅读规则必须是对象')
  const header = typeof value.header === 'string' ? value.header : JSON.stringify(value.header || {})
  if (/(?:cookie|authorization|x-api-key)["']?\s*:/i.test(header) || /[?&](token|access_token|api_key|password)=/i.test(key))
    throw new Error('请先移除书源里的私密请求头或凭据')
  const stamp = Number(value.lastUpdateTime)
  const version = String(value.version ?? (Number.isFinite(stamp) && stamp > 1e11 && stamp < 1e14
    ? new Date(stamp).toISOString().slice(0, 10) : '')).slice(0,64)
  return { key, name, version, value }
}

function comic(text) {
  // Treat untrusted scripts only as text. Never import or execute a source.
  let root
  try { root = strictParser.parse(text).topNode } catch { throw new Error('漫画脚本有语法错误') }
  if (root.getChild('ImportDeclaration') || root.getChild('ExportDeclaration'))
    throw new Error('漫画源不能依赖模块导入或导出')
  const raw = node => text.slice(node.from, node.to)
  const classes = root.getChildren('ClassDeclaration').filter(node => {
    const base = node.getChild('VariableName')
    return base && raw(base) === 'ComicSource' && node.getChild('VariableDefinition')
  })
  if (classes.length !== 1 || text.match(/class\s+([A-Za-z_$][\w$]*)\s+extends\s+ComicSource\b/)?.[1] !== raw(classes[0].getChild('VariableDefinition')))
    throw new Error('请提供一个顶层 class … extends ComicSource 的 Venera 脚本')
  const fields = new Map()
  for (const prop of classes[0].getChild('ClassBody').getChildren('PropertyDeclaration')) {
    const k = prop.getChild('PropertyDefinition')
    const v = prop.getChild('String')
    if (k && v && !prop.getChild('static')) fields.set(raw(k), raw(v).slice(1,-1).trim())
  }
  const sourceKey = fields.get('key')
  const version = fields.get('version') || ''
  const name = fields.get('name')
  if (!sourceKey || !name) throw new Error('漫画类需要字符串形式的 key 和 name')
  if (version.length > 64 || (text.match(/(?:^|[;{\n])\s*(?:this\.)?version\s*=\s*['"\x60]([^'"\x60\r\n]{1,64})['"\x60]/m)?.[1]?.trim() || '') !== version)
    throw new Error('漫画版本号需要是长度不超过 64 的明确字符串')
  const preset = installed.get(sourceKey)
  return { key: preset?.[0] ?? sourceKey, name: preset?.[1] ?? name, version, sourceKey }
}

// 只读模块的公开元数据，管理页不运行上传的脚本。
function listen(text) {
  try { strictParser.parse(text) } catch { throw new Error('听书模块语法无效') }
  const fields = text.match(/^\s*export\s+default\s*\{([^{}]*)\}\s*;?\s*$/m)?.[1]
  if (!fields || !/\blist\b/.test(fields) || !/\bdetail\b/.test(fields) || !/\bplay\b/.test(fields))
    throw new Error('听书模块应默认导出 list、detail 和 play')
  const value = key => fields.match(new RegExp('(?:^|,)\\s*'+key+'\\s*:\\s*["\\x27]([^"\\x27\\r\\n]+)["\\x27]'))?.[1]?.trim()
  const key = value('id'), version = value('version') || '1.0.0'
  if (!/^[a-z][a-z0-9_-]{0,39}$/.test(key || '') || key === 'index' || !/^[\w.-]{1,40}$/.test(version))
    throw new Error('请检查听书源的 id 和 version')
  const special = /(?:^|,)\s*special\s*:\s*true\s*(?:,|$)/.test(fields)
  return { key, version, name:value('name'), hot:value('hot') || '热门排行', special }
}

export function parseSource(kind, text) {
  if (!['novel','comic','listen'].includes(kind) || typeof text !== 'string' || !text.trim()) throw new Error('请选择有效的源文件')
  if (size(text) > 1_500_000) throw new Error('单个源不能超过 1.5 MB')
  if (/(?:github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(text))
    throw new Error('请先移除私密凭据')
  const data = kind === 'novel' ? novel(text) : kind === 'listen' ? listen(text) : comic(text)
  if (kind === 'novel' && size(JSON.stringify(data.value, null, 2) + '\n') > 1_500_000)
    throw new Error('格式化后的小说源不能超过 1.5 MB')
  if (!data.name || data.name.length > 40 || /[\x00-\x1f\x7f]/.test(data.name)) throw new Error('需要 1–40 字的源名称')
  if (!data.key || /^invalid:|[\x00-\x1f\x7f]/.test(data.key) || (kind === 'comic' && data.key.length > 40))
    throw new Error('源标识无效或过长')
  return { kind, ...data }
}

export function validateChange(items, previous, next) {
  if (previous) {
    if (previous.kind !== next.kind || previous.key !== next.key)
      throw new Error('更新时请保留原书源地址或源标识。不同的源请另行添加')
    if (next.kind === 'comic' && next.version && previous.version === next.version)
      throw new Error('请同时修改漫画脚本的 version，否则已订阅的客户端会跳过更新')
  } else if (items.some(it => it.kind === next.kind && it.key === next.key)) {
    throw new Error('这个源已存在，请选择原条目更新')
  }
}
