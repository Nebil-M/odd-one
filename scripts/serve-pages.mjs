// Minimal test-only server that reproduces GitHub Pages' /odd-one/ URL prefix.
// Vite preview serves dist at the origin root, so it cannot validate this path.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const prefix = '/odd-one/';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
  if (pathname === '/odd-one') {
    response.writeHead(308, { Location: prefix }).end();
    return;
  }
  if (!pathname.startsWith(prefix)) {
    response.writeHead(404).end('Not found');
    return;
  }

  let relative;
  try { relative = decodeURIComponent(pathname.slice(prefix.length)); }
  catch { response.writeHead(400).end('Invalid URL'); return; }
  if (!relative || relative === '/') relative = 'index.html';
  const target = resolve(root, relative);
  if (!target.startsWith(root + sep)) {
    response.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const body = await readFile(target);
    response.writeHead(200, {
      'Content-Type': types[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    }).end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(5190, '127.0.0.1', () => {
  console.log('Serving the Pages artifact at http://127.0.0.1:5190/odd-one/');
});
