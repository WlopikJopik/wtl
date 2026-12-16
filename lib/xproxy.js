'use strict';
// Локальный прокси для сайта с прицелами. Свой порт и свой «корень»: сайт открывается как http://127.0.0.1:PORT/,
// поэтому пути вида /_next/... работают без переписывания. Запросы к сайту делает приложение (net.fetch Electron,
// то есть с системным прокси/VPN), а из ответов убираются заголовки, которые мешают встраиванию.
const http = require('http');
const { net, UA } = require('./util');

const DEFAULT_UPSTREAM = 'https://www.deadlockit.com';
const DROP_RES = new Set(['content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'content-encoding',
  'content-length', 'transfer-encoding', 'connection', 'strict-transport-security', 'set-cookie', 'alt-svc']);
const TEXT = /^(text\/|application\/(javascript|json|xml|x-javascript|manifest\+json))/i;
const MAX_BODY = 1 << 20;

let server = null;
let current = null; // { url, upstream }

function rewriteText(body, upstream, origin) {
  const host = new URL(upstream).host.replace(/^www\./, '');
  // абсолютные ссылки на сам сайт → на локальный адрес прокси
  return body.replace(new RegExp(`https?:\\/\\/(?:www\\.)?${host.replace(/\./g, '\\.')}`, 'gi'), origin)
    .replace(new RegExp(`https?:\\\\/\\\\/(?:www\\.)?${host.replace(/\./g, '\\.')}`, 'gi'), origin.replace(/\//g, '\\/'));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function makeHandler(upstream, port) {
  return async (req, res) => {
    const host = (req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(403); return res.end('forbidden'); }
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) { res.writeHead(405); return res.end(); }
    const origin = `http://127.0.0.1:${port}`;
    try {
      const target = new URL(req.url, upstream); // req.url всегда путь: чужой хост подставить нельзя
      if (target.origin !== new URL(upstream).origin) { res.writeHead(400); return res.end('bad path'); }
      const headers = { 'User-Agent': req.headers['user-agent'] || UA, Accept: req.headers.accept || '*/*', 'Accept-Language': req.headers['accept-language'] || 'en' };
      if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
      if (req.headers.range) headers.Range = req.headers.range;
      const init = { method: req.method, headers, redirect: 'manual', signal: AbortSignal.timeout(30000) };
      if (req.method === 'POST') init.body = await readBody(req);
      const r = await net.fetch(target.href, init);
      const out = {};
      r.headers.forEach((v, k) => { if (!DROP_RES.has(k.toLowerCase())) out[k] = v; });
      if (out.location) out.location = rewriteText(out.location, upstream, origin);
      const type = r.headers.get('content-type') || '';
      let buf = Buffer.from(await r.arrayBuffer());
      if (TEXT.test(type)) buf = Buffer.from(rewriteText(buf.toString('utf8'), upstream, origin));
      out['content-length'] = buf.length;
      out['cache-control'] = 'no-store';
      res.writeHead(r.status, out);
      res.end(req.method === 'HEAD' ? undefined : buf);
    } catch (e) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Прокси прицелов: ${e.message}`);
    }
  };
}

// запускается один раз и по требованию; port=0 — любой свободный
function start(upstream = DEFAULT_UPSTREAM, port = 0) {
  if (current && current.upstream === upstream) return Promise.resolve(current);
  return new Promise((resolve, reject) => {
    if (server) { server.closeAllConnections(); server.close(); }
    server = http.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const p = server.address().port;
      server.on('request', makeHandler(upstream, p));
      current = { url: `http://127.0.0.1:${p}/`, upstream, port: p };
      resolve(current);
    });
  });
}

const info = () => current;
const stop = () => { if (server) { server.closeAllConnections(); server.close(); } server = null; current = null; };

module.exports = { start, stop, info, rewriteText, DEFAULT_UPSTREAM };
