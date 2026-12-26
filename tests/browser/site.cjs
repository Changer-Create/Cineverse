// One local server per test process. The OS assigns the port before the page opens.
const http = require('node:http');
const path = require('node:path');
const { readFile, realpath } = require('node:fs/promises');

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

async function startSite(log = () => {}) {
  const root = await realpath(path.resolve(__dirname, '../..'));
  const server = http.createServer(async (req, res) => {
    res.once('finish', () => log(`${req.method} ${req.url} ${res.statusCode}\n`));
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    try {
      const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1) || 'index.html';
      const type = types[path.extname(name)];
      // Serve the public site only. No repository metadata or directories outside this copy.
      if (!type || !/^(?:(?:assets|styles|features)\/)?[\w.-]+$/.test(name) || name.startsWith('.')) {
        return res.writeHead(404).end();
      }
      const file = await realpath(path.join(root, name));
      if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.byteLength });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    })
  };
}

function launchBrowser() {
  const { chromium } = require('playwright');
  return chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
}

module.exports = { startSite, launchBrowser };
