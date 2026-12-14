/**
 * Pluc-Insta High-Performance Local Server
 * Zero external runtime dependencies: uses native Node.js http, fs, path, and child_process.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { computePrimitives } = require('./lib/primitives');

const PORT = process.env.PORT || 3030;
const DATA_FILE = path.join(__dirname, 'data', 'instagram.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('[server] Error reading store:', e.message);
  }
  return { accounts: {}, meta: {} };
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API: GET /api/data
  if (req.method === 'GET' && pathname === '/api/data') {
    const store = readStore();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(store));
    return;
  }

  // API: GET /api/analysis
  if (req.method === 'GET' && pathname === '/api/analysis') {
    const handle = urlObj.searchParams.get('handle') || 'pluctv';
    const store = readStore();
    const acc = store.accounts?.[handle] || store.accounts?.['valuenetworkventures'];
    if (!acc) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Account @${handle} not found` }));
      return;
    }
    const primitives = computePrimitives(acc, store.accounts);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(primitives));
    return;
  }

  // API: POST /api/ingest
  if (req.method === 'POST' && pathname === '/api/ingest') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let payload = {};
      try { payload = JSON.parse(body); } catch (_) {}
      const targetHandle = (payload.handle || 'pluctv').replace(/^@/, '').trim().toLowerCase();
      const days = parseInt(payload.days, 10) || 45;

      console.log(`[server] Triggering live harvester for @${targetHandle} (${days} days)...`);
      const scriptPath = path.join(__dirname, 'scripts', 'fetch_pluc_instagram.py');

      execFile('uv', ['run', '--with', 'playwright', 'python', scriptPath, String(days)], {
        cwd: __dirname,
        timeout: 120000
      }, (err, stdout, stderr) => {
        if (err) {
          console.warn(`[server] Harvester warning: ${err.message}`);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', message: err.message, output: stdout || stderr }));
          return;
        }

        const freshStore = readStore();
        const acc = freshStore.accounts?.[targetHandle] || freshStore.accounts?.['pluctv'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'success',
          handle: targetHandle,
          totalPosts: acc?.posts?.length || 0,
          output: stdout
        }));
      });
    });
    return;
  }

  // API: GET /api/thumb?code=<shortcode>
  if (req.method === 'GET' && pathname === '/api/thumb') {
    const sc = (urlObj.searchParams.get('code') || '').trim();
    if (!sc) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Missing code parameter');
      return;
    }

    const https = require('https');
    const embedUrl = `https://www.instagram.com/p/${sc}/embed/captioned/`;
    https.get(embedUrl, { headers: { 'User-Agent': 'curl/8.23.0' } }, (embedRes) => {
      let body = '';
      embedRes.on('data', chunk => { body += chunk; });
      embedRes.on('end', () => {
        const m = body.match(/"contextJSON":"(.*?)"\}\]\]/);
        if (m) {
          try {
            const clean = JSON.parse(JSON.parse(`"${m[1]}"`));
            const rawUrl = clean?.gql_data?.shortcode_media?.display_url;
            if (rawUrl) {
              const imgUrl = rawUrl.replace(/\\\//g, '/');
              https.get(imgUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (imgRes) => {
                if (imgRes.statusCode === 200) {
                  res.writeHead(200, {
                    'Content-Type': imgRes.headers['content-type'] || 'image/jpeg',
                    'Cache-Control': 'public, max-age=86400'
                  });
                  imgRes.pipe(res);
                  return;
                }
                res.writeHead(302, { 'Location': 'https://via.placeholder.com/300x300?text=Instagram+Media' });
                res.end();
              }).on('error', () => {
                res.writeHead(302, { 'Location': 'https://via.placeholder.com/300x300?text=Instagram+Media' });
                res.end();
              });
              return;
            }
          } catch (_) {}
        }
        res.writeHead(302, { 'Location': 'https://via.placeholder.com/300x300?text=Instagram+Media' });
        res.end();
      });
    }).on('error', () => {
      res.writeHead(302, { 'Location': 'https://via.placeholder.com/300x300?text=Instagram+Media' });
      res.end();
    });
    return;
  }

  // Static File Serving
  let relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  let filePath = path.join(PUBLIC_DIR, relativePath);
  if (!fs.existsSync(filePath)) {
    filePath = path.join(__dirname, relativePath);
  }

  // Fallback for data/instagram.json and data/trends.json
  if (pathname === '/data/instagram.json') {
    filePath = DATA_FILE;
  }
  if (pathname === '/data/trends.json') {
    filePath = path.join(__dirname, 'data', 'trends.json');
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`[✓] Pluc-Insta Server running at http://localhost:${PORT}`);
    console.log(`    Data API:     http://localhost:${PORT}/api/data`);
    console.log(`    Analysis API: http://localhost:${PORT}/api/analysis?handle=pluctv`);
  });
}

module.exports = server;
