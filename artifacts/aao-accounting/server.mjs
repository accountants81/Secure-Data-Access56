import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.txt':  'text/plain',
};

const cache = new Map();

// Pre-load and gzip the main HTML file at startup so all requests are instant
let htmlCache = null;
const HTML_FILE = path.join(__dirname, 'index.html');

function preloadHtml() {
  try {
    const data = fs.readFileSync(HTML_FILE);
    zlib.gzip(data, { level: 6 }, (err, gzipped) => {
      if (err) {
        htmlCache = { data, gzipped: null };
        console.log(`HTML loaded: ${(data.length / 1024 / 1024).toFixed(1)} MB (gzip failed: ${err.message})`);
      } else {
        htmlCache = { data, gzipped };
        console.log(`HTML pre-loaded: ${(data.length / 1024 / 1024).toFixed(1)} MB → ${(gzipped.length / 1024).toFixed(0)} KB gzipped`);
      }
    });
  } catch (e) {
    console.error('Failed to preload HTML:', e.message);
  }
}
preloadHtml();

function serveFile(req, res, filePath, contentType) {
  const acceptsGzip = (req.headers['accept-encoding'] || '').includes('gzip');
  const isHtml = contentType && contentType.includes('text/html');
  const isStatic = !isHtml;

  if (isStatic && cache.has(filePath)) {
    const { data, gzipped } = cache.get(filePath);
    const headers = {
      'Content-Type': contentType || 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
    };
    if (acceptsGzip && gzipped) {
      headers['Content-Encoding'] = 'gzip';
      res.writeHead(200, headers);
      res.end(gzipped);
    } else {
      res.writeHead(200, headers);
      res.end(data);
    }
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const headers = {
      'Content-Type': contentType || 'application/octet-stream',
    };

    if (isHtml) {
      headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    } else {
      headers['Cache-Control'] = 'public, max-age=86400';
    }

    if (acceptsGzip) {
      zlib.gzip(data, (err2, gzipped) => {
        if (!err2) {
          headers['Content-Encoding'] = 'gzip';
          if (isStatic) cache.set(filePath, { data, gzipped });
          res.writeHead(200, headers);
          res.end(gzipped);
        } else {
          res.writeHead(200, headers);
          res.end(data);
        }
      });
    } else {
      if (isStatic) cache.set(filePath, { data, gzipped: null });
      res.writeHead(200, headers);
      res.end(data);
    }
  });
}

const server = http.createServer((req, res) => {
  let url = req.url.split('?')[0];

  if (url === '/' || url === '/index.html') {
    // Serve from pre-loaded in-memory cache (fast path)
    const acceptsGzip = (req.headers['accept-encoding'] || '').includes('gzip');
    const htmlHeaders = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    };
    if (htmlCache) {
      if (acceptsGzip && htmlCache.gzipped) {
        htmlHeaders['Content-Encoding'] = 'gzip';
        res.writeHead(200, htmlHeaders);
        res.end(htmlCache.gzipped);
      } else {
        res.writeHead(200, htmlHeaders);
        res.end(htmlCache.data);
      }
      return;
    }
    // Fallback: preload not finished yet, read from disk
    serveFile(req, res, HTML_FILE, 'text/html; charset=utf-8');
  } else if (url === '/manifest.json') {
    // Never cache manifest — browser must always get fresh icons/config
    const mPath = path.join(__dirname, 'public', 'manifest.json');
    fs.readFile(mPath, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not Found'); return; }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      });
      res.end(data);
    });
  } else if (url === '/sw.js') {
    // Never cache service worker — browser must always check for updates
    const swPath = path.join(__dirname, 'public', 'sw.js');
    fs.readFile(swPath, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not Found'); return; }
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      });
      res.end(data);
    });
  } else if (url === '/icon-192.png') {
    serveFile(req, res, path.join(__dirname, 'public', 'icon-192.png'), 'image/png');
  } else if (url === '/icon-512.png') {
    serveFile(req, res, path.join(__dirname, 'public', 'icon-512.png'), 'image/png');
  } else if (url === '/icon.jpg' || url === '/apple-touch-icon.png' || url === '/apple-touch-icon') {
    serveFile(req, res, path.join(__dirname, 'public', 'icon-192.png'), 'image/png');
  } else if (url === '/favicon.svg' || url === '/favicon.ico') {
    serveFile(req, res, path.join(__dirname, 'public', 'favicon.svg'), 'image/svg+xml');
  } else if (url === '/robots.txt') {
    serveFile(req, res, path.join(__dirname, 'public', 'robots.txt'), 'text/plain');
  } else if (url === '/xlsx-lib.js') {
    serveFile(req, res, path.join(__dirname, 'public', 'xlsx-lib.js'), 'application/javascript; charset=utf-8');
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AAO Accounting Office server running at http://0.0.0.0:${PORT}`);
});
