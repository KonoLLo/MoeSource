import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml'}
const port = Number(process.env.PORT || 4175)
createServer(async(req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/MoeMedia-API\//,'/')
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(resolve(dist) + sep) || !types[extname(file)]) throw new Error()
    const data = await readFile(file)
    res.writeHead(200, { 'Content-Type':types[extname(file)] + '; charset=utf-8', 'Cache-Control':'no-store' })
    res.end(data)
  } catch { res.writeHead(404); res.end() }
}).listen(port,'127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/MoeMedia-API/'))
