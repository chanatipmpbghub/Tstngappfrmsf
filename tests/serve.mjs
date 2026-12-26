// A tiny web server for the tests. Everything after "?" is ignored, as on GitHub Pages.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

/** @param {string|Object<string,string>} root a folder, or folders by first path part: { planner: '/a', frameroll: '/b' } */
export async function serve(root) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]), base = root;
    if (typeof root === 'object') { const [, first, ...rest] = p.split('/'); base = root[first]; p = '/' + rest.join('/'); }
    if (p.endsWith('/')) p += 'index.html';
    const file = base && path.join(base, p);
    fs.readFile(file && file.startsWith(base) ? file : '/nowhere', (err, data) => {
      res.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(p)] ?? 'text/plain', 'cache-control': 'max-age=0' });
      res.end(err ? 'Not found' : data);
    });
  });
  await new Promise(r => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}
