import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const port = Number(process.env.PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.gluffy': 'application/vnd.gluffy+json', '.gliffy': 'application/json', '.svg': 'image/svg+xml' };
export function allowedPath(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\\') || decoded.split('/').some(part => part.startsWith('.'))) return null;
  const path = resolve(root, '.' + (decoded === '/' ? '/index.html' : decoded));
  if (path !== root && !path.startsWith(root + sep)) return null;
  // Only the app and public sample files are served, never workspace files or credentials.
  if (path !== resolve(root, 'index.html') && !['src', 'fixtures'].some(dir => path.startsWith(resolve(root, dir) + sep))) return null;
  return path;
}

const server = createServer(async (req, res) => {
  const path = allowedPath(new URL(req.url, 'http://localhost').pathname);
  if (!path || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404).end('Not found'); return; }
  try {
    if (!(await stat(path)).isFile()) throw new Error('Not a file');
    const data = await readFile(path);
    res.writeHead(200, {
      'Content-Type': types[extname(path)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end('Not found'); }
});
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.on('error', error => { console.error(`Cannot start Gluffy: ${error.message}`); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Gluffy: http://127.0.0.1:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
