// 悦听吧的公开 MP3 只提供数字 IP 地址，线上 Workers 的 fetch 无法读取。
// 仅连接这个固定的公开音频服务，不接受客户端指定主机、路径或其他请求头。
const hostname = '60.168.76.185'
const port = 35662
const host = hostname + ':' + port
const maxHeader = 16384

async function readHeader(reader) {
  const bytes = new Uint8Array(maxHeader)
  let used = 0
  while (used < maxHeader) {
    const {value,done} = await reader.read()
    if (done) break
    for (let i=0; i<value.length && used<maxHeader; i++) {
      bytes[used++] = value[i]
      if (used<4 || value[i]!==10 || bytes[used-2]!==13 || bytes[used-3]!==10 || bytes[used-4]!==13) continue
      const [line,...fields] = new TextDecoder().decode(bytes.subarray(0,used-4)).split('\r\n')
      const status = Number(line.match(/^HTTP\/1\.[01] (\d{3})\b/)?.[1])
      const headers = new Headers()
      for (const field of fields) {
        const colon = field.indexOf(':')
        if (colon>0) headers.append(field.slice(0,colon),field.slice(colon+1).trim())
      }
      return {status,headers,first:value.subarray(i+1)}
    }
  }
  throw Error('音频响应头无效')
}

export async function yuetingAudio(target, range, signal) {
  if (target.origin!=='http://'+host || target.username || target.password || target.hash ||
      target.search.length>1024 || [...target.searchParams.keys()].some(k=>k!=='token' && k!=='expire') ||
      !/^\/myfiles\/host\/listen\/booksdir\/[\w%-]+\/[\w%-]+\.mp3$/i.test(target.pathname) ||
      /%(?:2f|5c|0d|0a|00)/i.test(target.pathname)) throw Error('音频地址无效')
  if (range && !/^bytes=(?:\d{1,14}-\d{0,14}|-\d{1,14})$/.test(range)) throw Error('请求范围无效')
  const { connect } = await import('cloudflare:sockets')
  const socket = connect({hostname,port})
  const close = () => { void socket.close().catch(()=>{}) }
  const timer = setTimeout(close,15000)
  signal.addEventListener('abort',close,{once:true})
  try {
    // 使用无分块编码的 HTTP/1.0，按原始字节转发，保留浏览器拖动进度所需的 206。
    const lines = ['GET '+target.pathname+target.search+' HTTP/1.0','Host: '+host,'User-Agent: MoeSource/1.0',
      'Connection: close','Accept-Encoding: identity']
    if (range) lines.push('Range: '+range)
    const writer = socket.writable.getWriter()
    await writer.write(new TextEncoder().encode(lines.join('\r\n')+'\r\n\r\n'))
    writer.releaseLock()
    const reader = socket.readable.getReader()
    const {status,headers,first} = await readHeader(reader)
    if (status===416) {
      close()
      const size = headers.get('content-range')?.match(/^bytes \*\/(\d+)$/)?.[1]
      return new Response(null,{status,headers:size?{'Content-Range':'bytes */'+size}:{}})
    }
    const length = Number(headers.get('content-length'))
    if (![200,206].includes(status) || headers.has('transfer-encoding') || headers.has('content-encoding') ||
        headers.get('content-type')?.split(';')[0]!=='audio/mpeg' || !Number.isSafeInteger(length) ||
        length<=0 || length>512*1024*1024 || first.length>length) throw Error('无效的音频响应')
    const out = new Headers({'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Cache-Control':'private, no-store'})
    if (status===206) {
      const parts = headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
      if (!parts || Number(parts[2])-Number(parts[1])+1!==length || Number(parts[2])>=Number(parts[3]))
        throw Error('音频响应范围无效')
      out.set('Content-Range',parts[0])
    }
    // FixedLengthStream 让 Workers 自动设置 Content-Length，并保持背压，不把整章读入内存。
    const {readable,writable} = new FixedLengthStream(length)
    reader.releaseLock()
    const forward = async () => {
      if (first.length) {
        const writer = writable.getWriter()
        await writer.write(first)
        writer.releaseLock()
      }
      await socket.readable.pipeTo(writable)
    }
    void forward().catch(()=>writable.abort().catch(()=>{})).finally(close)
    return new Response(readable,{status,headers:out})
  } catch(error) {
    close()
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort',close)
  }
}
