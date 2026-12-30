import { timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { panel } from './panel.js'

const privateHeaders = { 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer' }
const denied = (status, error) => Response.json({ error }, { status, headers:privateHeaders })

function equalText(a, b) {
  if (typeof a !== 'string' || !a || typeof b !== 'string') return false
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// This check only guards the web tool. Public Meting clients never need its password.
export async function unlockPanel(request, env) {
  if (request.method !== 'POST') return denied(405, '请用 POST 登录')
  const pass = env.METING_PASSWORD
  if (typeof pass !== 'string' || !pass.trim() || pass.length > 256 ||
      pass === env.METING_TOKEN || pass === env.ACCESS_TOKEN)
    return denied(503,'请设置独立的 METING_PASSWORD')
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' ||
      !request.body || Number(request.headers.get('content-length')) > 2048)
    return denied(400,'请求格式错误')
  const reader=request.body.getReader()
  const bytes=new Uint8Array(2048)
  let length=0
  let password
  try {
    while (true) {
      const {done,value}=await reader.read()
      if (done) break
      if (length+value.length>bytes.length) {
        await reader.cancel()
        return denied(413,'请求过大')
      }
      bytes.set(value,length)
      length+=value.length
    }
    password=JSON.parse(new TextDecoder().decode(bytes.subarray(0,length)))?.password
  } catch { return denied(400,'请求格式错误') }
  if (!equalText(password, pass)) return denied(401,'口令不正确')
  return Response.json({panel}, {headers:privateHeaders})
}
