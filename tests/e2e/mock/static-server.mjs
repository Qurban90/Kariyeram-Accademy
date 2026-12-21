/** Kiçik statik server (SPA): faylı tapmasa index.html verir (expo-router ünvanları birbaşa açılır). */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain',
}

/**
 * `port` 0 (defolt): əməliyyat sistemi boş port verir (paralel işə salmada toqquşma yoxdur); `origin` faktiki portdan qurulur.
 * `close()` açıq keep-alive bağlantılarını da bağlayır, yoxsa brauzerin boş bağlantısı serverin bağlanmasını gecikdirir.
 */
export async function startStaticServer(dir, port = 0) {
  const root = normalize(dir) + sep
  const server = createServer((req, res) => {
    let p = '/'
    try { p = decodeURIComponent((req.url || '/').split('?')[0]) } catch { /* zədəli ünvan: index */ }
    let f = normalize(join(root, p))
    if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) f = join(root, 'index.html')
    res.setHeader('content-type', TYPES[extname(f)] || 'application/octet-stream')
    res.setHeader('cache-control', 'no-store')
    createReadStream(f).pipe(res)
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  const actual = server.address().port
  return {
    origin: `http://127.0.0.1:${actual}`,
    close: () => new Promise((r) => {
      server.close(() => r())
      server.closeAllConnections?.()
    }),
  }
}
